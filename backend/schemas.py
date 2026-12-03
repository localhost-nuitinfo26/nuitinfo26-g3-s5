from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, StrictBool, field_validator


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
    retention_days: int = Field(default=30, ge=0, le=3650, strict=True)


class Login(Payload):
    email: EmailStr = Field(max_length=254)
    password: str = Field(min_length=1, max_length=1024)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class DemoActor(Payload):
    email: EmailStr


class Pagination(Payload):
    limit: int = Field(default=100, ge=1, le=200)
    offset: int = Field(default=0, ge=0)
