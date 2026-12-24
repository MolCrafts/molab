"""The scheduler destinations molq knows, for whoever registers a compute target.

An attempt's own job is read under its run
(``GET …/runs/{id}/executions/{eNN}/job``).
"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ..deps.auth import require_registry_access

router = APIRouter(
    prefix="/plugins/molq", tags=["molq"], dependencies=[Depends(require_registry_access)]
)


class DestinationSummary(BaseModel):
    id: str
    name: str
    scheduler: str


class DestinationsResponse(BaseModel):
    registryId: str
    destinations: list[DestinationSummary]


@router.get("/destinations", response_model=DestinationsResponse)
def list_destinations() -> DestinationsResponse:
    """List registered destinations without contacting schedulers or SSH hosts."""
    from molab.workspace.connection import get_client

    client = get_client()
    return DestinationsResponse(
        registryId=client.rpc("molq.hello")["registry_id"],
        destinations=[DestinationSummary(**item) for item in client.clusters.list()],
    )
