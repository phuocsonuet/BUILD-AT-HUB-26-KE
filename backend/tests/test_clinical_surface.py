"""Clinical-safety API surface checks."""

from pathlib import Path


def test_unsupported_cognitive_rehabilitation_endpoint_is_not_registered():
    # Keep this source-level so the guard does not require the optional local
    # speech runtime merely to inspect the API contract.
    server_source = (Path(__file__).resolve().parents[1] / "server.py").read_text(encoding="utf-8")

    assert "/preventative-care-recommendations" not in server_source
    assert "preventative_care" not in server_source
    assert '@app.post("/analyze-transcript")' in server_source
