import { z } from "zod";

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_RULES = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

export const PASSWORD_MESSAGE =
  "Password must be at least 8 characters with an uppercase letter, a lowercase letter and a number.";

const email = z
  .string({ error: "Enter a valid email address." })
  .trim()
  .max(254, "Enter a valid email address.")
  .regex(EMAIL_REGEX, "Enter a valid email address.");

/** Cognito caps passwords at 256 characters. */
const newPassword = (message = PASSWORD_MESSAGE) =>
  z.string({ error: message }).max(256, message).regex(PASSWORD_RULES, message);

const requiredText = (message: string, max = 254) =>
  z.string({ error: message }).trim().min(1, message).max(max, message);

/** `email` is still accepted as the old name for `identifier`. */
export const loginSchema = z
  .object({
    identifier: z.string().trim().max(254).optional(),
    email: z.string().trim().max(254).optional(),
    password: z
      .string({ error: "Password is required." })
      .min(1, "Password is required.")
      .max(256, "Password is too long."),
  })
  .transform((v) => ({ identifier: v.identifier || v.email || "", password: v.password }))
  .refine((v) => v.identifier.length > 0, {
    message: "Email or phone number is required.",
    path: ["identifier"],
  });

export const signupSchema = z.object({
  firstName: requiredText("First and last name are required.", 100),
  lastName: requiredText("First and last name are required.", 100),
  email,
  // Normalised (and rejected when invalid) by normalizePhone() in the route.
  phone: requiredText("Enter a valid phone number.", 32),
  password: newPassword(),
  phoneVerifiedToken: z.string().max(4096).optional().default(""),
  role: z.enum(["parent", "teacher"], { error: "Invalid account type." }),
});

export const confirmSchema = z.object({
  email: requiredText("Email and code are required."),
  code: requiredText("Email and code are required.", 32),
});

export const resendCodeSchema = z.object({
  email: requiredText("Email is required."),
});

export const forgotPasswordSchema = z.object({
  email: requiredText("Please enter your email address."),
});

export const resetPasswordSchema = z.object({
  email: requiredText("Email and code are required."),
  code: requiredText("Email and code are required.", 32),
  newPassword: newPassword(),
});

export const newPasswordSchema = z.object({
  newPassword: newPassword(),
});

export const changePasswordSchema = z.object({
  currentPassword: z
    .string({ error: "Enter your current password." })
    .min(1, "Enter your current password.")
    .max(256, "Enter your current password."),
  newPassword: newPassword(
    "New password must be at least 8 characters with an uppercase letter, a lowercase letter and a number.",
  ),
});

export const checkAvailabilitySchema = z.object({
  email,
  phone: requiredText("Enter a valid phone number.", 32),
});
