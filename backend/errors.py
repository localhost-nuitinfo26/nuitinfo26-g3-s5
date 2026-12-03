class DomainError(Exception):
    def __init__(self, message, status=400, code="invalid_operation"):
        super().__init__(message)
        self.status = status
        self.code = code
