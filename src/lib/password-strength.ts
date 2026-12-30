/**
 * Password guidance shared by the auth pages (signup meter + numeric
 * keypad-password meter on the reset page). Pure scoring only — the server
 * remains the authority (8–72 chars for account passwords, 12–72 digits
 * for the board keypad password).
 */

export interface PasswordAssessment {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
}

export function assessPassword(password: string): PasswordAssessment {
  if (password.length < 8) return { score: 0, label: "Too short" };
  const points =
    (password.length >= 12 ? 1 : 0) +
    (/[a-z]/.test(password) && /[A-Z]/.test(password) ? 1 : 0) +
    (/\d/.test(password) ? 1 : 0) +
    (/[^A-Za-z0-9]/.test(password) ? 1 : 0);
  if (points === 0) return { score: 1, label: "Weak" };
  if (points === 1) return { score: 2, label: "Fair" };
  if (points === 2) return { score: 3, label: "Good" };
  return { score: 4, label: "Strong" };
}

export interface NumericPinAssessment extends PasswordAssessment {
  /** True when the value is 12–72 digits (the keypad-password rule). */
  valid: boolean;
  uniqueDigits: number;
}

export function assessNumericPin(pin: string): NumericPinAssessment {
  const digitsOnly = /^\d*$/.test(pin);
  const uniqueDigits = new Set(pin.replace(/\D/g, "").split("")).size;
  const valid = digitsOnly && pin.length >= 12 && pin.length <= 72;
  if (pin.length < 12) return { score: 0, label: "Too short", valid, uniqueDigits };
  if (!digitsOnly) return { score: 0, label: "Digits only", valid, uniqueDigits };
  if (uniqueDigits < 4) return { score: 1, label: "Weak — too repetitive", valid, uniqueDigits };
  if (pin.length >= 48 && uniqueDigits >= 8) return { score: 4, label: "Strong", valid, uniqueDigits };
  if (pin.length >= 32 && uniqueDigits >= 6) return { score: 3, label: "Good", valid, uniqueDigits };
  if (pin.length >= 20 && uniqueDigits >= 5) return { score: 2, label: "Fair", valid, uniqueDigits };
  return { score: 1, label: "Weak", valid, uniqueDigits };
}
