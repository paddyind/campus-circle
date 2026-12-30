from pydantic import BaseModel, EmailStr, Field, model_validator
from typing import Literal, Optional
from datetime import date, datetime

class UserBase(BaseModel):
    email: EmailStr
    full_name: str

class ParentCreate(UserBase):
    join_code: str
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8)
    phone: Optional[str] = None

class StudentCreate(UserBase):
    """Students from 14 sign up themselves; younger children are added by a parent."""
    join_code: str
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8)
    dob: date
    school_id: str
    class_id: Optional[str] = None
    parent_email: Optional[EmailStr] = None  # needed under 18

class GuestCreate(UserBase):
    """Someone whose school doesn't use CampusCircle, to apply for open events."""
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=8)
    phone: str = Field(min_length=5, max_length=30)

class EventApplication(BaseModel):
    """Members choose a child (or themselves) their school approved. Guests write who takes part."""
    student_id: Optional[str] = None
    full_name: Optional[str] = Field(None, min_length=2, max_length=100)
    dob: Optional[date] = None
    grade: Optional[int] = Field(None, ge=1, le=12)
    school_name: Optional[str] = Field(None, min_length=2, max_length=150)
    is_parent: bool = False

class ApplicationReply(BaseModel):
    reply: str = Field(min_length=1, max_length=1000)

class ApplicationUpdate(BaseModel):
    """Changes to one's own application while waiting."""
    reply: Optional[str] = Field(None, max_length=1000)
    full_name: Optional[str] = Field(None, min_length=2, max_length=100)
    dob: Optional[date] = None
    school_id: Optional[str] = None
    class_id: Optional[str] = None
    parent_email: Optional[EmailStr] = None

class ConsentAnswer(BaseModel):
    agree: bool

class ApprovalDecision(BaseModel):
    decision: Literal["approved", "declined", "more_info"]
    checks: list[str] = []
    note: Optional[str] = Field(None, max_length=1000)  # for admins only
    message: Optional[str] = Field(None, max_length=1000)  # shown to the person

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str

class EventRules(BaseModel):
    """Who can take part. The names match the columns of the events table."""
    audience: Literal["school", "open"] = "school"
    needs_approval: bool = False  # for members of the school; guests always need it
    application_deadline: Optional[datetime] = None
    min_age: Optional[int] = Field(None, ge=2, le=100)
    max_age: Optional[int] = Field(None, ge=2, le=100)
    min_grade: Optional[int] = Field(None, ge=1, le=12)
    max_grade: Optional[int] = Field(None, ge=1, le=12)
    max_per_school: Optional[int] = Field(None, ge=1)
    invited_tenants: Optional[list[str]] = None  # None: any school
    public_notice: Optional[str] = Field(None, max_length=500)  # anyone can read this when the event is open

    @model_validator(mode="after")
    def _ranges(self):
        for name in ("age", "grade"):
            low, high = getattr(self, f"min_{name}"), getattr(self, f"max_{name}")
            if low is not None and high is not None and low > high:
                raise ValueError(f"The lowest {name} is higher than the highest {name}.")
        if self.invited_tenants is not None:
            self.invited_tenants = sorted(set(self.invited_tenants)) or None  # an empty list also means any school
        return self

class EventCreate(EventRules):
    title: str
    description: Optional[str] = None
    start_time: str
    end_time: Optional[str] = None
    location: Optional[str] = None
    school_id: Optional[str] = None
    max_registrations: Optional[int] = None
    is_published: Optional[bool] = True
    registration_cancellation_cutoff: Optional[str] = None

class EventUpdate(EventRules):
    title: Optional[str] = None
    description: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    location: Optional[str] = None
    school_id: Optional[str] = None
    max_registrations: Optional[int] = None
    is_published: Optional[bool] = None
    registration_cancellation_cutoff: Optional[str] = None

class Event(EventCreate):
    id: str
    application_deadline: Optional[str] = None  # already text, like the other times
    current_registrations: Optional[int] = 0

    class Config:
        from_attributes = True

class SchoolCreate(BaseModel):
    name: str
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    website: Optional[str] = None

class SchoolUpdate(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    website: Optional[str] = None

class School(SchoolCreate):
    id: str

    class Config:
        from_attributes = True

class UserProfile(UserBase):
    id: str
    role: str
    phone: Optional[str] = None
    dob: Optional[date] = None
    school_id: Optional[str] = None
    class_id: Optional[str] = None
    is_super_admin: Optional[bool] = False
    approval_status: Optional[str] = None

    class Config:
        from_attributes = True

class EventRegistration(BaseModel):
    user_id: str
    event_id: str
    status: Literal["registered", "pending"] = "registered"

    class Config:
        from_attributes = True

class ProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    dob: Optional[date] = None

class ContactSubmission(BaseModel):
    submission_type: str  # feedback, complaint, suggestion, general
    subject: str
    message: str
    related_event_id: Optional[str] = None
    related_organizer_id: Optional[str] = None

class ContactSubmissionResponse(BaseModel):
    id: str
    submission_type: str
    subject: str
    message: str
    status: str
    created_at: str

    class Config:
        from_attributes = True

class ChildCreate(BaseModel):
    """Schema for adding a child under 14 (no login account needed)"""
    full_name: str
    dob: date
    email: Optional[str] = None  # Optional, defaults to parent's email
    school_id: Optional[str] = None
    class_id: Optional[str] = None

class ChildUpdate(BaseModel):
    """Schema for updating child information"""
    full_name: Optional[str] = None
    email: Optional[str] = None
    dob: Optional[date] = None
    school_id: Optional[str] = None
    class_id: Optional[str] = None

class EventRegistrationRequest(BaseModel):
    """Schema for event registration with optional student_id for parents"""
    student_id: Optional[str] = None  # Required for parents, not needed for students
    
    class Config:
        from_attributes = True
