"""Tests for :func:`molab.workflow.contract.validate_workflow_contract`.

One clean contract (checked against its spec) passes every check; each
:class:`ValidationCheckId` member then owns a negative case (fails with the
expected ``check_id`` / target / severity). ``ValidationReport.ok = not
any(severity == 'error')`` is exercised via the per-check severity override,
and :func:`default_validation_checks` must ship a default for every id.
"""

from __future__ import annotations

from molab.workflow.contract import (
    DeclaredFile,
    TaskInputSpec,
    TaskIO,
    TaskOutputSpec,
    ValidationCheck,
    ValidationCheckId,
    WorkflowContract,
    default_validation_checks,
    validate_workflow_contract,
)


def _emitted_check_ids(report) -> set[ValidationCheckId]:  # type: ignore[no-untyped-def]
    return {issue.check_id for issue in report.issues}


def test_default_checks_cover_every_validation_check_id() -> None:
    """A new id without a default would be caught here."""
    assert {c.id for c in default_validation_checks()} == set(ValidationCheckId)


def test_clean_contract_passes_every_check_against_its_spec() -> None:
    """Distinct file paths, an acyclic sourced data edge, resolvable
    ``produced_by``, aligned names and a task set matching the spec ⇒ no issue."""
    from molab.workflow.compiler import Workflow
    from molab.workflow.task import Task

    class Inert(Task):
        async def execute(self, ctx):  # type: ignore[no-untyped-def, override]
            return None

    spec = (
        Workflow(name="wf").add(Inert(), name="A").add(Inert(), name="B", depends_on=["A"])
    ).compile()
    contract = WorkflowContract(
        workflow_hash=spec.workflow_hash,
        task_io=(
            TaskIO(
                task_id="A",
                outputs=(TaskOutputSpec(name="x", type="int"),),
                files=(DeclaredFile(path="a/x.json", produced_by="A"),),
            ),
            TaskIO(
                task_id="B",
                inputs=(TaskInputSpec(name="x", type="int", source="A"),),
                files=(DeclaredFile(path="b/y.json", produced_by="B"),),
            ),
        ),
    )
    rep = validate_workflow_contract(contract, spec=spec)
    assert rep.issues == ()
    assert rep.ok is True


class TestUniqueFilePaths:
    def test_fails_on_duplicate_path(self) -> None:
        contract = WorkflowContract(
            workflow_hash="workflow_00000000",
            task_io=(
                TaskIO(
                    task_id="A",
                    files=(DeclaredFile(path="dup.json", produced_by="A"),),
                ),
                TaskIO(
                    task_id="B",
                    files=(DeclaredFile(path="dup.json", produced_by="B"),),
                ),
            ),
        )
        rep = validate_workflow_contract(contract)
        assert ValidationCheckId.unique_file_paths in _emitted_check_ids(rep)
        issue = next(i for i in rep.issues if i.check_id is ValidationCheckId.unique_file_paths)
        assert issue.target == "dup.json"
        assert issue.severity == "error"
        assert rep.ok is False


class TestAcyclicDataEdges:
    def test_fails_on_cycle(self) -> None:
        contract = WorkflowContract(
            workflow_hash="workflow_00000000",
            task_io=(
                TaskIO(
                    task_id="A",
                    inputs=(TaskInputSpec(name="x", type="int", source="B"),),
                ),
                TaskIO(
                    task_id="B",
                    inputs=(TaskInputSpec(name="y", type="int", source="A"),),
                ),
            ),
        )
        rep = validate_workflow_contract(contract)
        assert ValidationCheckId.acyclic_data_edges in _emitted_check_ids(rep)
        assert rep.ok is False


class TestEveryInputHasSource:
    def test_fails_without_spec_when_source_none(self) -> None:
        contract = WorkflowContract(
            workflow_hash="workflow_00000000",
            task_io=(
                TaskIO(
                    task_id="A",
                    inputs=(TaskInputSpec(name="x", type="int"),),
                ),
            ),
        )
        rep = validate_workflow_contract(contract)
        assert ValidationCheckId.every_input_has_source in _emitted_check_ids(rep)
        issue = next(
            i for i in rep.issues if i.check_id is ValidationCheckId.every_input_has_source
        )
        assert issue.target == "A"
        assert rep.ok is False


class TestProducedByResolves:
    def test_fails_on_unknown_task(self) -> None:
        contract = WorkflowContract(
            workflow_hash="workflow_00000000",
            task_io=(
                TaskIO(
                    task_id="A",
                    files=(DeclaredFile(path="a.json", produced_by="ghost"),),
                ),
            ),
        )
        rep = validate_workflow_contract(contract)
        assert ValidationCheckId.produced_by_resolves in _emitted_check_ids(rep)
        issue = next(i for i in rep.issues if i.check_id is ValidationCheckId.produced_by_resolves)
        assert issue.target == "a.json"
        assert rep.ok is False


class TestOutputsMatchDownstreamInputs:
    def test_warns_on_name_mismatch_and_severity_override_flips_ok(self) -> None:
        """Warning by default (report stays ok); a consumer promoting the check
        to error severity flips ``report.ok`` to False."""
        contract = WorkflowContract(
            workflow_hash="workflow_00000000",
            task_io=(
                TaskIO(
                    task_id="A",
                    outputs=(TaskOutputSpec(name="x", type="int"),),
                ),
                TaskIO(
                    task_id="B",
                    inputs=(TaskInputSpec(name="y", type="int", source="A"),),
                ),
            ),
        )
        rep = validate_workflow_contract(contract)
        assert ValidationCheckId.outputs_match_downstream_inputs in _emitted_check_ids(rep)
        issue = next(
            i for i in rep.issues if i.check_id is ValidationCheckId.outputs_match_downstream_inputs
        )
        assert issue.severity == "warning"
        # Warning-only ⇒ report still ok.
        assert rep.ok is True

        promoted = contract.model_copy(
            update={
                "validation_checks": (
                    ValidationCheck(
                        id=ValidationCheckId.outputs_match_downstream_inputs,
                        severity="error",
                    ),
                )
            }
        )
        assert validate_workflow_contract(promoted).ok is False


class TestNoOrphanTasks:
    """Spec-aware check: inert without a spec, cross-checks the spec task set
    against ``contract.task_io`` when a spec is supplied."""

    def test_no_op_without_spec(self) -> None:
        contract = WorkflowContract(
            workflow_hash="workflow_00000000",
            task_io=(TaskIO(task_id="phantom"),),
        )
        rep = validate_workflow_contract(contract, spec=None)
        assert ValidationCheckId.no_orphan_tasks not in _emitted_check_ids(rep)

    def test_fails_when_spec_has_task_absent_from_contract(self) -> None:
        from molab.workflow.compiler import Workflow
        from molab.workflow.task import Task

        class Inert(Task):
            async def execute(self, ctx):  # type: ignore[no-untyped-def, override]
                return None

        spec = (
            Workflow(name="wf").add(Inert(), name="A").add(Inert(), name="B", depends_on=["A"])
        ).compile()
        # Contract is missing TaskIO for "B".
        contract = WorkflowContract(
            workflow_hash=spec.workflow_hash,
            task_io=(TaskIO(task_id="A"),),
        )
        rep = validate_workflow_contract(contract, spec=spec)
        assert ValidationCheckId.no_orphan_tasks in _emitted_check_ids(rep)
        bad = [i for i in rep.issues if i.check_id is ValidationCheckId.no_orphan_tasks]
        assert any(i.target == "B" for i in bad)
        assert rep.ok is False
