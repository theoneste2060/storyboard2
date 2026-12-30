import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { assessNumericPin, assessPassword } from "../lib/password-strength";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("password strength scorer (auth pages)", () => {
  it("scores account passwords by length and variety", () => {
    expect(assessPassword("")).toEqual({ score: 0, label: "Too short" });
    expect(assessPassword("abc123")).toEqual({ score: 0, label: "Too short" });
    expect(assessPassword("abcdefgh")).toEqual({ score: 1, label: "Weak" });
    expect(assessPassword("Abcdefgh1").score).toBe(3);
    expect(assessPassword("Abcdefgh1!").score).toBe(4);
    expect(assessPassword("Abcdefghij1!")).toEqual({ score: 4, label: "Strong" });
    expect(assessPassword("abcdefghijkl").score).toBe(2);
  });

  it("scores numeric keypad passwords by length and digit variety", () => {
    expect(assessNumericPin("12345678901").score).toBe(0);
    expect(assessNumericPin("111111111111").label).toContain("repetitive");
    expect(assessNumericPin("123456789012").valid).toBe(true);
    expect(assessNumericPin("12345678901234567890").score).toBe(2);
    expect(assessNumericPin("314159265358979323846264338327950288419716939937510").score).toBe(4);
    expect(assessNumericPin("1234abcd5678").valid).toBe(false);
    expect(assessNumericPin("123456789012").uniqueDigits).toBe(10);
  });

  it("login page wires toggle, caps-lock, strength meter, remember-email, and shake", () => {
    const login = read("src/routes/login.tsx");
    expect(login).toContain("PasswordVisibilityToggle");
    expect(login).toContain("CapsLockHint");
    expect(login).toContain("StrengthMeter");
    expect(login).toContain("assessPassword(password)");
    expect(login).toContain("getModifierState");
    expect(login).toContain("scylla_login_email");
    expect(login).toContain("auth-shake");
    expect(login).toContain("auth-enter");
    expect(login).toContain("Loader2");
    expect(existsSync(join(root, "src/components/auth/password-field.tsx"))).toBe(true);
    const styles = read("src/styles.css");
    expect(styles).toContain("@keyframes scylla-shake");
    expect(styles).toContain("@keyframes scylla-fade-up");
    expect(styles).toContain(".auth-shake");
  });

  it("reset page is branded with a digit meter and live match indicator", () => {
    const reset = read("src/routes/reset-password.tsx");
    expect(reset).toContain("LogoMark");
    expect(reset).toContain("assessNumericPin");
    expect(reset).toContain("StrengthMeter");
    expect(reset).toContain("Passwords match");
    expect(reset).toContain("Back to sign in");
    // original reset contract preserved
    expect(reset).toContain("/api/auth/reset-password");
    expect(reset).toContain("token_hash");
  });

  it("board unlock keypad shows PIN dots and shakes on a wrong password", () => {
    const markup = read("src/lib/storyboard-markup.html");
    expect(markup).toContain('id="pinDots"');
    expect(markup).toContain(".pin-dots");
    expect(markup).toContain("scyllaShake");
    const board = read("public/storyboard.js");
    expect(board).toContain("function updatePinDots()");
    expect(board).toContain("function shakeLoginCard()");
    expect(board).toContain("shakeLoginCard();");
  });
});
