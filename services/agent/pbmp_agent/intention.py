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
        "retrieve_rights",
        "retrieve_obligations",
        "retrieve_bye_law",
        "validate_rule",
        "raise_ticket",
        "retrieve_ticket_status",
        "modify_ticket",
        "cancel_ticket",
        "escalate_ticket",
        "retrieve_dues",
        "calculate_penalty",
        "retrieve_payments",
        "retrieve_sales",
        "retrieve_sales_forecast",
        "retrieve_governance_rule",
        "retrieve_knowledge",
        "evaluate_project_status",
    ]
    project_id: str | None = None
    product_id: str | None = None
    geography: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    title: str | None = None
    ticket_id: str | None = None
    unit_id: str | None = None
    rule_id: str | None = None
    topic: str | None = None
    limit: int = Field(default=5, ge=1, le=20)
    offset: int = Field(default=0, ge=0)


class IntentionProposal(BaseModel):
    """JSON the interpreter is allowed to return before PBMP validation."""

    intention: str
    project_id: str | None = None
    product_id: str | None = None
    geography: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    title: str | None = None
    ticket_id: str | None = None
    unit_id: str | None = None
    rule_id: str | None = None
    topic: str | None = None
    limit: int | None = None
    offset: int | None = None
