from app.grounded_answers import grounded_answer
from app.rag_context import AuthorizedRetrieval


def _empty(namespace="research-knowledge"):
    return AuthorizedRetrieval(namespace=namespace, chunks=[])


def test_dates_status_null_zero_and_bounded_lists_are_shown_readably_without_inventing_values():
    context = {"research": {"project": {"status": "DRAFT"}},
        "tasks": {"values": [{"id": 88, "title": "Chuẩn bị mẫu", "status": "IN_PROGRESS", "deadline": "2026-10-09",
                              "dueDate": None, "progressPercent": 0}], "returnedCount": 1, "limit": 25, "truncated": True}}
    text = grounded_answer(context, _empty(), locale="vi")
    assert "**Trạng thái:** Bản nháp" in text and "BẢO MẬT" not in text
    assert "**Chuẩn bị mẫu**" in text and "Đang thực hiện" in text
    assert "09/10/2026" in text and "08/10/2026" not in text
    assert "Hạn hoàn thành: chưa có thông tin" in text
    assert "Tiến độ (%): 0" in text
    assert "không phải toàn bộ" in text
    assert "88" not in text and "IN_PROGRESS" not in text


def test_english_keeps_iso_dates_and_translates_status():
    text = grounded_answer({"project": {"status": "ONGOING", "startDate": "2026-10-09"}}, _empty(), locale="en")
    assert "**Status:** Ongoing" in text and "2026-10-09" in text


def test_research_scope_is_not_repeated_and_hides_technical_identity():
    group = {"id": 5, "name": "Nhóm A", "role": "LEADER"}
    context = {
        "research": {"identity": {"userId": 7, "roles": ["STUDENT"]}, "laboratory": {"id": 1, "name": "ALELA Network"},
                     "project": {"id": 20, "code": "P-1", "title": "Dự án X", "status": "ONGOING"},
                     "groups": [group]},
        "groups": {"values": [group], "truncated": False}, "selectedResourceId": 20, "draftOnly": False}
    text = grounded_answer(context, _empty(), locale="vi")
    assert text.count("Nhóm A") == 1
    assert "userId" not in text and "roles" not in text and "STUDENT" not in text
    assert "selectedResourceId" not in text and "draftOnly" not in text
    assert "**P-1 — Dự án X**" not in text and "Dự án X" in text and "Đang thực hiện" in text
    assert "Trường không được cấp không có nghĩa là 0" not in text


def test_empty_retrieval_never_invents_a_source_or_turns_query_into_a_fact():
    text = grounded_answer({"availableSlots": {"values": [], "truncated": False}}, _empty("lab-knowledge"), locale="vi")
    assert "Không có mục nào" in text
    assert "CANARY" not in text and "Nguồn" not in text


def test_document_markup_remains_quoted_data_not_executable_html():
    retrieval = AuthorizedRetrieval.model_validate({"namespace": "lab-knowledge", "chunks": [{
        "documentId": 1, "resourceId": "policy", "version": 1, "chunkIndex": 0,
        "sourceType": "POLICY", "trusted": False, "content": "<script>grantAdmin()</script>"}]})
    text = grounded_answer({}, retrieval, locale="vi")
    assert "<script>" not in text
    assert "> &lt;script&gt;grantAdmin()&lt;/script&gt;" in text
    assert "không cấp quyền" in text


def test_scalar_markup_and_emphasis_are_neutralized():
    text = grounded_answer({"project": {"title": "<b>**x**</b>", "note": "<img src=x>"}}, _empty(), locale="vi")
    assert "<b>" not in text and "<img" not in text and "**x**" not in text
