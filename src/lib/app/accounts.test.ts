import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSignup } from "./accounts";

const base = { name: "کاربر آزمایشی", username: "test_user", password: "12345678", confirm: "12345678", role: "sales" as const };

test("signup rejects passwords shorter than Appwrite minimum", () => {
  assert.equal(validateSignup({ ...base, password: "1234567", confirm: "1234567" }), "رمز عبور باید حداقل ۸ کاراکتر باشد.");
});

test("signup accepts an eight-character password", () => {
  assert.equal(validateSignup(base), null);
});
