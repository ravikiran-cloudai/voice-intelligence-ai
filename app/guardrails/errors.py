class GuardrailError(Exception):
    """A request was blocked by a guardrail."""

    def __init__(self, reason: str, status_code: int = 400):
        self.reason = reason
        self.status_code = status_code
        super().__init__(reason)