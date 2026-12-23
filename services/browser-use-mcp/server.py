"""Controlled Browser Use MCP server for PBMP.

Chat gets one task tool. The browser stays inside this container, on an allowlist,
and never receives a PBMP database password.
"""

import os

from fastapi.responses import JSONResponse
from fastmcp import FastMCP

from guard import allowed_domains, reject_task

mcp = FastMCP(name="PBMP Browser Use")


def result_text(history):
    if history is None:
        return ""
    final = getattr(history, "final_result", None)
    value = final() if callable(final) else final
    if value:
        return str(value).strip()
    text = getattr(history, "text", None)
    if text:
        return str(text).strip()
    partial = getattr(history, "partial", None)
    if partial:
        return str(partial).strip()
    error = getattr(history, "error", None)
    if error:
        return f"Browser Use could not finish: {error}"
    status = getattr(history, "status", None)
    if status:
        return f"Browser Use stopped with status {status}."
    return str(history).strip()


async def run_browser_task(task, domains):
    from browser_use import Agent, Browser, ChatOpenAI

    steps = int(os.environ.get("PBMP_BROWSER_MAX_STEPS") or "6")
    timeout = int(os.environ.get("PBMP_BROWSER_TIMEOUT_S") or "70")
    os.environ.setdefault("ANONYMIZED_TELEMETRY", "false")
    browser = Browser(
        "chromium",
        headless=True,
        allowed_domains=domains,
        block_ip_addresses=True,
    )
    agent = Agent(
        (
            f"{task}\n\n"
            "Open the URL in the local Chromium browser with new_tab(url), then wait_for_load(). "
            "Read page_info() and js('document.body.innerText'). "
            "Use page_info()['title'] as the heading when it is present. "
            "Return plain text with the heading and the visible page text. "
            "Do not use requests, urllib, http_get, or BeautifulSoup. "
            "If a DOM query fails, still return the title and page text."
        ),
        llm=ChatOpenAI(model=os.environ.get("PBMP_BROWSER_MODEL") or "gpt-4o-mini"),
        browser=browser,
        web_search=False,
        use_vision=False,
        judge=False,
        highlight_actions=False,
        extend_system_message=(
            "Use the Chromium browser helpers. Do not fetch pages with Python HTTP clients. "
            "Answer in plain text. Return only the visible page text needed for the task. "
            "Do not log in, type a password, pay, or upload a file. "
            "If a login, payment, or upload is required, stop and say so."
        ),
    )
    history = await agent.run(max_steps=max(1, min(steps, 12)), timeout=max(15, min(timeout, 90)))
    text = result_text(history)
    return text[:8000] or "Browser Use opened the page but returned no text."


@mcp.tool()
async def browse_website(task: str) -> str:
    """Open an allowed public website and return the visible text. Do not log in, pay, or upload."""
    domains = allowed_domains()
    reason = reject_task(task, domains)
    if reason:
        return reason
    if not os.getenv("OPENAI_API_KEY"):
        return "Browser Use needs OPENAI_API_KEY in this service."
    try:
        return await run_browser_task(task.strip(), domains)
    except Exception as error:
        return f"Browser Use could not finish: {error}"


@mcp.custom_route("/health", methods=["GET"])
async def health_check(request):
    domains = allowed_domains()
    return JSONResponse({
        "status": "healthy",
        "service": "pbmp-browser-use",
        "allowed_domain_count": len(domains),
    })


def run_server():
    transport = os.getenv("MCP_TRANSPORT", "stdio").lower()
    port = int(os.getenv("PBMP_BROWSER_PORT") or "8010")
    if transport == "streamable-http":
        mcp.run(transport="streamable-http", host="0.0.0.0", port=port)
    elif transport == "sse":
        mcp.run(transport="sse", host="0.0.0.0", port=port)
    else:
        mcp.run(transport="stdio")


if __name__ == "__main__":
    run_server()
