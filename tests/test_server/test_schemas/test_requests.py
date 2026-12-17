"""Unit tests for experiment and workflow-document request models."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from molab.server.schemas.requests import (
    ExecutionAttemptCreateRequest,
    ExecutionCreateRequest,
    ExperimentCreateRequest,
    RunCreateRequest,
    WorkflowDocumentRequest,
)


class TestExperimentCreateRequest:
    def test_string_workflow_source_rejected(self) -> None:
        with pytest.raises(ValidationError):
            ExperimentCreateRequest(name="e", workflow_source="x.py")


class TestWorkflowDocumentRequest:
    def test_convert_to_document_camel_case_alias(self) -> None:
        request = WorkflowDocumentRequest.model_validate(
            {"document": {}, "convertToDocument": True}
        )

        assert request.convert_to_document is True


class TestRunParamRequests:
    def test_run_create_rejects_parameters(self) -> None:
        with pytest.raises(ValidationError, match="parameters"):
            RunCreateRequest.model_validate({"parameters": {"seed": 1}})

    def test_execution_create_rejects_parameters(self) -> None:
        with pytest.raises(ValidationError, match="parameters"):
            ExecutionCreateRequest.model_validate(
                {"projectId": "p", "experimentId": "e", "parameters": {"seed": 1}}
            )

        request = ExecutionCreateRequest.model_validate(
            {"projectId": "p", "experimentId": "e", "params": {"seed": 1}}
        )
        assert request.params == {"seed": 1}


class TestExecutionAttemptCreateRequest:
    def test_retry_mode_is_rejected_and_rerun_accepted(self) -> None:
        with pytest.raises(ValidationError):
            ExecutionAttemptCreateRequest.model_validate({"mode": "retry"})
        assert ExecutionAttemptCreateRequest.model_validate({"mode": "rerun"}).mode == "rerun"
