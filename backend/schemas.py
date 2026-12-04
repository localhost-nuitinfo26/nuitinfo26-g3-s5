from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, StrictBool, field_validator, model_validator


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class EmployeeData(Payload):
    full_name: str = Field(min_length=1, max_length=200)
    email: EmailStr = Field(max_length=254)
    department: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=100)
    timezone: str = "UTC"
    preferred_language: Literal["FR", "EN"] = "EN"
    manager_id: int = Field(gt=0, strict=True)
    start_date: AwareDatetime

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        return str(value).lower()

    @field_validator("timezone")
    @classmethod
    def valid_timezone(cls, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Unknown IANA timezone") from None
        return value


class HardwareCheck(Payload):
    is_available: StrictBool
    comment: str = Field(default="", max_length=2000)


class Comment(Payload):
    comment: str = Field(default="", max_length=2000)


class Offboarding(Payload):
    departure_date: AwareDatetime
    retention_plan: Literal["STANDARD", "LONG"]
    retention_days: Literal[30, 90, 180, 365]
    retention_legal_basis: Literal["6(1)(a)", "6(1)(b)", "6(1)(c)", "6(1)(d)", "6(1)(e)", "6(1)(f)"]
    retention_purpose: str = Field(min_length=10, max_length=1000)

    @model_validator(mode="after")
    def matching_retention_plan(self):
        if self.retention_plan == "STANDARD" and self.retention_days != 30:
            raise ValueError("Standard retention is 30 days")
        if self.retention_plan == "LONG" and self.retention_days not in {90, 180, 365}:
            raise ValueError("Long retention must be 90, 180 or 365 days")
        return self


class Rejection(Payload):
    reason: str = Field(min_length=3, max_length=2000)


class Login(Payload):
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=1, max_length=1024)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class DemoActor(Payload):
    email: EmailStr


class Pagination(Payload):
    limit: int = Field(default=100, ge=1, le=200)
    offset: int = Field(default=0, ge=0)


class ChecklistUpdate(Payload):
    completed: StrictBool
