"""Round-trip + safety tests for the YAML / contract surface of
:class:`molab.workflow.codec.WorkflowCodec`.

The plain IR↔Python↔spec surfaces live in ``test_codec.py``; this file owns the
YAML surface and the contract sidecar it carries:

- ``WorkflowContract`` → dict → YAML → dict → contract is field-equal.
- ``spec_to_yaml`` ⇄ ``yaml_to_spec`` is byte-stable through the JSON IR.
- ``yaml_to_ir`` refuses unsafe YAML tags (``safe_load``) and non-dict roots.
"""

from __future__ import annotations

import pytest
import yaml

from molab.workflow.codec import default_codec
from molab.workflow.contract import (
    DeclaredFile,
    TaskInputSpec,
    TaskIO,
    TaskOutputSpec,
    ValidationCheck,
    ValidationCheckId,
    WorkflowContract,
)


def _sample_contract() -> WorkflowContract:
    return WorkflowContract(
        workflow_hash="workflow_00000000",
        task_io=(
            TaskIO(
                task_id="A",
                outputs=(TaskOutputSpec(name="x", type="int"),),
                files=(
                    DeclaredFile(
                        path="out/a.json",
                        mime="application/json",
                        produced_by="A",
                    ),
                ),
            ),
            TaskIO(
                task_id="B",
                inputs=(TaskInputSpec(name="x", type="int", source="A", description="from A"),),
            ),
        ),
        validation_checks=(
            ValidationCheck(
                id=ValidationCheckId.outputs_match_downstream_inputs,
                severity="error",
            ),
        ),
    )


class TestWorkflowCodecYamlRoundTrip:
    def test_contract_survives_dict_yaml_dict_chain_field_equal(self) -> None:
        contract = _sample_contract()
        text = default_codec.ir_to_yaml(default_codec.contract_to_dict(contract))
        rebuilt = default_codec.dict_to_contract(default_codec.yaml_to_ir(text))
        assert rebuilt == contract

    def test_spec_survives_yaml_round_trip_through_ir(self) -> None:
        """``spec_to_yaml`` ⇄ ``yaml_to_spec`` is IR-stable (slugged tasks only)."""
        from molab.workflow.compiler import Workflow
        from molab.workflow.registry import default_registry
        from molab.workflow.task import Task

        class Inert(Task):
            async def execute(self, ctx):  # type: ignore[no-untyped-def, override]
                return None

        if not default_registry.has("test.inert_yaml_rt"):
            default_registry.register("test.inert_yaml_rt", Inert)

        spec = (
            Workflow(name="rt").add(Inert(), name="A").add(Inert(), name="B", depends_on=["A"])
        ).compile()
        text = default_codec.spec_to_yaml(spec)
        spec2 = default_codec.yaml_to_spec(text)
        assert default_codec.spec_to_ir(spec) == default_codec.spec_to_ir(spec2)


class TestWorkflowCodecYamlSafety:
    def test_yaml_to_ir_rejects_python_object_tag(self) -> None:
        """``!!python/object`` is rejected by ``safe_load`` — the codec forwards
        the error rather than constructing an arbitrary object."""
        unsafe = "!!python/object/apply:os.system [echo hello]\n"
        with pytest.raises(yaml.YAMLError):
            default_codec.yaml_to_ir(unsafe)

    def test_yaml_to_ir_rejects_non_dict_root(self) -> None:
        """A list-rooted YAML doc isn't an IR shape; the loader rejects it."""
        with pytest.raises(ValueError):
            default_codec.yaml_to_ir("- a\n- b\n")
