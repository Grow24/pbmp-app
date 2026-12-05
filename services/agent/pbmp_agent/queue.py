"""Optional Valkey queue. The HTTP call waits for the same result it does today."""

import asyncio
import json
from typing import Any, Awaitable, Callable


class AgentQueue:
    def __init__(self, url: str) -> None:
        self.url = url
        self.redis = None
        self.task: asyncio.Task | None = None
        self.handler: Callable[[dict], Awaitable[dict]] | None = None

    async def open(self, handler: Callable[[dict], Awaitable[dict]]) -> None:
        from redis.asyncio import Redis

        self.handler = handler
        self.redis = Redis.from_url(self.url, decode_responses=True)
        await self.redis.ping()
        self.task = asyncio.create_task(self._loop())

    async def submit(self, job: dict) -> dict:
        if self.redis is None:
            raise RuntimeError("Valkey is not connected.")
        await self.redis.lpush("pbmp:jobs", json.dumps(job))
        found = await self.redis.blpop(f"pbmp:result:{job['job_id']}", timeout=90)
        if not found:
            raise TimeoutError("The agent job did not finish.")
        parsed = json.loads(found[1])
        return parsed if isinstance(parsed, dict) else {"response": str(parsed), "authorized": False}

    async def close(self) -> None:
        if self.task is not None:
            self.task.cancel()
        if self.redis is not None:
            await self.redis.aclose()

    async def _loop(self) -> None:
        assert self.redis is not None and self.handler is not None
        while True:
            found = await self.redis.brpop("pbmp:jobs", timeout=5)
            if not found:
                continue
            job = json.loads(found[1])
            try:
                state: dict[str, Any] = await self.handler(job)
            except Exception as error:
                state = {"authorized": False, "response": str(error), "tool": None}
            key = f"pbmp:result:{job['job_id']}"
            await self.redis.lpush(key, json.dumps(state, default=str))
            await self.redis.expire(key, 120)
