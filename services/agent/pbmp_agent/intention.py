"""Structured intentions. The model proposes one. PBMP accepts or rejects it."""

from typing import Literal

from pydantic import BaseModel, Field


class UserContext(BaseModel):
    user_id: str
    society_id: str


class StructuredIntention(BaseModel):
    intention: Literal[
        "list_projects",
        "get_project",
        "get_project_actuals",
        "get_project_risks",
        "get_project_benefits",
    ]
    project_id: str | None = None
    limit: int = Field(default=5, ge=1, le=20)
    offset: int = Field(default=0, ge=0)


class IntentionProposal(BaseModel):
    """JSON the interpreter is allowed to return before PBMP validation."""

    intention: str
    project_id: str | None = None
    limit: int | None = None
    offset: int | None = None
