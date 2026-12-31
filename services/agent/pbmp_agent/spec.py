"""PBMP Agent Specification. Deep Agents is the harness. PBMP owns the business rules."""

CAPABILITIES = (
    ("identity", "Identity, Purpose & Instructions"),
    ("communication", "Communication & Reception"),
    ("understanding", "Understanding & Interpretation"),
    ("memory", "Context & Memory"),
    ("knowledge", "Knowledge & Information Retrieval"),
    ("planning", "Reasoning, Decision-making & Planning"),
    ("coordination", "Coordination & Delegation"),
    ("action", "Action & Tool Execution"),
    ("response", "Response & Presentation"),
    ("governance", "Governance, Security & Human Control"),
    ("reliability", "Execution Management & Reliability"),
    ("evaluation", "Monitoring, Evaluation & Improvement"),
)

AGENT_SPECS = (
    {
        "id": "AGT.MAIN",
        "name": "PBMP Main Agent",
        "kind": "general-purpose",
        "roles": ["conversational", "orchestrator", "memory"],
        "purpose": "Talk with the customer, keep context, and delegate specialist work.",
        "tools": ["read_customer_preferences", "save_customer_preference", "request_booking", "draft_invoice"],
        "delegates": ["travel-planner", "booking-agent", "accounting-agent", "support-agent"],
        "approval_required": ["request_booking", "draft_invoice"],
        "llm": "pbmp-communication",
    },
    {
        "id": "AGT.TRAVEL",
        "name": "Travel Planner",
        "kind": "domain-specialist",
        "roles": ["planner", "research", "task-specialist"],
        "purpose": "Plan holidays, compare cities, hotels, and flights. Do not book.",
        "tools": ["search_destinations", "search_hotels", "search_flights"],
        "delegates": [],
        "approval_required": [],
        "llm": "pbmp-reasoning",
    },
    {
        "id": "AGT.BOOK",
        "name": "Booking Agent",
        "kind": "task-specialist",
        "roles": ["execution", "reviewer"],
        "purpose": "Request a booking only after the customer approves.",
        "tools": ["request_booking", "verify_booking"],
        "delegates": [],
        "approval_required": ["request_booking"],
        "llm": "pbmp-communication",
    },
    {
        "id": "AGT.BOOKS",
        "name": "Accounting Agent",
        "kind": "domain-specialist",
        "roles": ["research", "execution"],
        "purpose": "Read stored invoice-style figures. Do not invent a ledger.",
        "tools": ["draft_invoice"],
        "delegates": [],
        "approval_required": ["draft_invoice"],
        "llm": "pbmp-reasoning",
    },
    {
        "id": "AGT.SUPPORT",
        "name": "Support Agent",
        "kind": "domain-specialist",
        "roles": ["conversational", "research"],
        "purpose": "Answer customer-service questions from stored PBMP context.",
        "tools": ["read_customer_preferences"],
        "delegates": [],
        "approval_required": [],
        "llm": "pbmp-communication",
    },
)


def capability_ids() -> list[str]:
    return [item[0] for item in CAPABILITIES]


def spec_by_id(agent_id: str) -> dict | None:
    for spec in AGENT_SPECS:
        if spec["id"] == agent_id:
            return spec
    return None


def public_specs() -> list[dict]:
    return [
        {
            "id": spec["id"],
            "name": spec["name"],
            "kind": spec["kind"],
            "roles": list(spec["roles"]),
            "purpose": spec["purpose"],
            "tools": list(spec["tools"]),
            "delegates": list(spec["delegates"]),
            "approval_required": list(spec["approval_required"]),
        }
        for spec in AGENT_SPECS
    ]
