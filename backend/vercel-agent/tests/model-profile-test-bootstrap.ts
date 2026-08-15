// Node's --import runs before test modules initialize application imports.
// The ordinary suite must never accidentally construct an LLM provider.
process.env.MODEL_PROFILE = "test";
