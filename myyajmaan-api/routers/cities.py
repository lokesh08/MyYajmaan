from typing import List

from fastapi import APIRouter
from pydantic import BaseModel

from db import service_supabase

router = APIRouter(prefix="/cities", tags=["cities"])


class CityOut(BaseModel):
    id: str
    name: str
    state: str


@router.get("", response_model=List[CityOut])
def list_cities():
    if service_supabase is None:
        return []

    response = service_supabase.table("cities").select("id, name, state").order("name").execute()
    return response.data or []
