# ruff: noqa: RUF003 — the CJK text and full-width characters below are the
# fixtures under test; "fixing" them to ASCII would delete the test.
"""CJK-aware tokenization + BM25F ranking.

The load-bearing case is a natural-language question that shares **no substring**
with the document that answers it — which is the normal case in Chinese, and the
reason substring search was not good enough.
"""

from __future__ import annotations

from pathlib import Path

from molab.fs import LocalFS
from molab.knowledge import Knowledge, Note
from molab.knowledge.retrieval import Bm25fCorpus, tokenize
from tests.support.counting_fs import CountingFileSystem


class TestTokenize:
    """Terms, not substrings — and CJK without a segmenter."""

    def test_latin_runs_become_one_token_each(self) -> None:
        assert tokenize("Tg DSC 10k r_min") == ["tg", "dsc", "10k", "r_min"]

    def test_case_and_width_are_folded(self) -> None:
        # The full-width characters here are the fixture, not a typo: NFKC must
        # fold them onto ASCII so a paper pasted from a PDF still matches.
        full_width = "\uff34\uff47"  # Ｔｇ
        assert tokenize(full_width) == tokenize("TG") == ["tg"]

    def test_cjk_emits_unigrams_and_bigrams(self) -> None:
        assert tokenize("降温速率") == ["降", "温", "速", "率", "降温", "温速", "速率"]

    def test_mixed_script_splits_at_the_boundary(self) -> None:
        assert tokenize("计算Tg") == ["计", "算", "计算", "tg"]

    def test_punctuation_separates_rather_than_joins(self) -> None:
        assert tokenize("a, b; c") == ["a", "b", "c"]

    def test_empty_and_symbol_only_text_yield_no_terms(self) -> None:
        assert tokenize("") == []
        assert tokenize("—— !!! ") == []


class TestBm25fRank:
    """Scoring behaviour that callers depend on."""

    def test_ranks_the_document_containing_more_query_terms_first(self) -> None:
        docs = {
            "a": {"body": "alpha beta gamma"},
            "b": {"body": "alpha delta"},
        }
        ranked = Bm25fCorpus(docs).rank("alpha beta")
        assert next(d.key for d in ranked) == "a"

    def test_title_boost_outranks_body(self) -> None:
        docs = {
            "in-title": {"title": "diffusion", "body": "unrelated prose"},
            "in-body": {"title": "unrelated", "body": "diffusion mentioned once"},
        }
        ranked = Bm25fCorpus(docs).rank("diffusion")
        assert [d.key for d in ranked] == ["in-title", "in-body"]

    def test_documents_with_no_query_term_are_omitted(self) -> None:
        docs = {"a": {"body": "alpha"}, "b": {"body": "zeta"}}
        assert [d.key for d in Bm25fCorpus(docs).rank("alpha")] == ["a"]

    def test_matched_fields_report_where_the_terms_were(self) -> None:
        docs = {"a": {"title": "alpha", "body": "beta", "tags": ["gamma"]}}
        ranked = Bm25fCorpus(docs).rank("alpha gamma")
        assert ranked[0].matched_fields == ("tags", "title")

    def test_a_term_in_every_document_cannot_demote(self) -> None:
        # IDF is floored at zero: a universal term adds nothing, but must never
        # subtract — a negative weight would rank a document *below* one that
        # lacks the term it matched on.
        docs = {"a": {"body": "common alpha"}, "b": {"body": "common"}}
        ranked = Bm25fCorpus(docs).rank("common alpha")
        assert next(d.key for d in ranked) == "a"
        assert all(d.score >= 0.0 for d in ranked)

    def test_ties_break_deterministically_by_key(self) -> None:
        docs = {"b": {"body": "alpha"}, "a": {"body": "alpha"}}
        assert [d.key for d in Bm25fCorpus(docs).rank("alpha")] == ["a", "b"]

    def test_tags_are_tokenized_not_taken_whole(self) -> None:
        # A CJK tag must match a query naming only part of it.
        docs = {"a": {"tags": ["玻璃化转变"]}, "b": {"tags": ["其他"]}}
        assert [d.key for d in Bm25fCorpus(docs).rank("玻璃化")] == ["a"]

    def test_empty_query_or_corpus_ranks_nothing(self) -> None:
        assert Bm25fCorpus({"a": {"body": "alpha"}}).rank("") == []
        assert Bm25fCorpus({"a": {"body": "alpha"}}).rank("   ") == []
        assert Bm25fCorpus({}).rank("alpha") == []

    def test_len_and_contains_name_the_documents(self) -> None:
        corpus = Bm25fCorpus({"a": {"body": "alpha"}, "empty": {}})
        assert len(corpus) == 2
        assert "empty" in corpus
        assert "nope" not in corpus
        assert len(Bm25fCorpus({})) == 0

    def test_limit_caps_the_result(self) -> None:
        docs = {k: {"body": "alpha"} for k in ("a", "b", "c")}
        assert len(Bm25fCorpus(docs).rank("alpha", limit=2)) == 2


class TestChineseGoldenCase:
    def test_the_question_finds_the_protocol_note(self, tmp_path: Path) -> None:
        Note(tmp_path / "tg-protocol").write(
            "# 降温速率的选择\n\n计算 Tg 的时候, 降温速率以 1 K/ns 降温至 200 K, 取拐点。\n",
            tags=["tg", "protocol"],
        )
        Note(tmp_path / "cluster-usage").write(
            "# Cluster usage\n\nhow to submit jobs to the scheduler\n"
        )

        result = Knowledge(tmp_path).search("计算Tg的时候升降温怎么选择")

        assert result.hits[0].entry.path == "tg-protocol.md"
        assert result.hits[0].snippet is not None
        assert "降温速率" in result.hits[0].snippet
        cooled = Knowledge(tmp_path).search("降温速率")
        assert all(hit.entry.path != "cluster-usage.md" for hit in cooled.hits)
        opened = Note(tmp_path / result.hits[0].entry.path)
        assert "1 K/ns 降温至 200 K" in opened.read()


class TestSearchReadsEachBodyOnce:
    def test_four_documents_are_read_once_each(self, tmp_path: Path) -> None:
        for index in range(4):
            Note(tmp_path / f"n{index}").write(f"# N{index}\n\nalpha body {index}\n")
        fs = CountingFileSystem(LocalFS())
        fs.reset()

        Knowledge(tmp_path, fs=fs).search("alpha")

        for index in range(4):
            assert fs.for_basename(f"n{index}.md", "read_text") == 1
