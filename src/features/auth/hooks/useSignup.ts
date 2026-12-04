"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { SignupFormData, SignupFormErrors } from "@/features/auth/types/signup";
import { isValidPhoneNumber } from "react-phone-number-input";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function useSignup() {
  const router = useRouter();

  const [form, setForm] = useState<SignupFormData>({
    role: "parent",
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    otp: "",
    phoneOtp: "",
    password: "",
    confirmPassword: "",
    confirmedTeacherRole: false,
    acceptedTerms: false,
  });
  const [errors, setErrors] = useState<SignupFormErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [otpError, setOtpError] = useState("");
  const [phoneOtpError, setPhoneOtpError] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  // SMS (phone) OTP step - Indian numbers only; it runs before the account is
  // created, then the existing email-code step follows.
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [sendingPhoneOtp, setSendingPhoneOtp] = useState(false);
  const [verifyingPhone, setVerifyingPhone] = useState(false);
  const [phoneChallenge, setPhoneChallenge] = useState("");
  // A verified phone stays valid for 15 minutes, so a failed account creation
  // (e.g. email already used) can be retried without another SMS.
  const [phoneProof, setPhoneProof] = useState<{ phone: string; token: string } | null>(null);

  function updateField<K extends keyof SignupFormData>(
    key: K,
    value: SignupFormData[K],
  ) {
    setForm((prev) => ({
      ...prev,
      [key]: value,
    }));

    setErrors((prev) => ({
      ...prev,
      [key]: undefined,
    }));
  }

  function validateForm(): SignupFormErrors {
    const next: SignupFormErrors = {};

    if (!form.firstName.trim()) {
      next.firstName = "First name is required";
    }

    if (!form.lastName.trim()) {
      next.lastName = "Last name is required";
    }

    if (!form.email.trim()) {
      next.email = "Email is required";
    } else if (!EMAIL_REGEX.test(form.email.trim())) {
      next.email = "Enter a valid email address";
    }

    if (!form.phone.trim()) {
      next.phone = "Phone is required";
    } else if (!isValidPhoneNumber(form.phone)) {
      next.phone = "Enter a valid phone number";
    }

    if (!form.password) {
      next.password = "Password is required";
    } else if (form.password.length < 8) {
      next.password = "Must be at least 8 characters";
    } else if (!/[A-Z]/.test(form.password)) {
      next.password = "Must include an uppercase letter";
    } else if (!/[a-z]/.test(form.password)) {
      next.password = "Must include a lowercase letter";
    } else if (!/[0-9]/.test(form.password)) {
      next.password = "Must include a number";
    }

    if (!form.confirmPassword) {
      next.confirmPassword = "Please confirm your password";
    } else if (form.confirmPassword !== form.password) {
      next.confirmPassword = "Passwords do not match";
    }

    if (form.role === "teacher" && !form.confirmedTeacherRole) {
      next.confirmedTeacherRole =
        "Please confirm you are signing up as a teacher";
    }

    if (!form.acceptedTerms) {
      next.acceptedTerms = "You must accept the Terms & Conditions";
    }

    return next;
  }

  /** POSTs JSON to one of our own `/api/auth/*` routes; returns an error message or null. */
  async function postAuth(path: string, payload: Record<string, unknown>): Promise<string | null> {
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) return null;

      const data = await res.json().catch(() => ({}));
      return data.error || "Something went wrong. Please try again.";
    } catch {
      return "Network error. Please check your connection and try again.";
    }
  }

  /** Like postAuth, but also returns the JSON body on success. */
  async function postAuthJson(
    path: string,
    payload: Record<string, unknown>,
  ): Promise<{ error: string | null; data: Record<string, unknown> }> {
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) return { error: null, data };
      return { error: data.error || "Something went wrong. Please try again.", data };
    } catch {
      return {
        error: "Network error. Please check your connection and try again.",
        data: {},
      };
    }
  }

  /** Shows "email already used" / "phone already used" under the right fields. */
  function applyServerErrors(error: string, data: Record<string, unknown>) {
    const fieldErrors = data.fieldErrors as { email?: string; phone?: string } | undefined;

    if (fieldErrors) {
      setErrors((prev) => ({ ...prev, ...fieldErrors }));
      setSubmitError("");
      return;
    }

    setSubmitError(error);
  }

  /** Creates the account (Cognito then emails the verification code). */
  async function createAccount(phoneVerifiedToken?: string): Promise<boolean> {
    setSendingOtp(true);

    const { error, data } = await postAuthJson("/api/auth/signup", {
      email: form.email.trim(),
      password: form.password,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      phone: form.phone,
      role: form.role,
      phoneVerifiedToken,
    });

    setSendingOtp(false);

    if (error) {
      applyServerErrors(error, data);
      return false;
    }

    setOtpSent(true);
    return true;
  }

  async function sendPhoneOtp(): Promise<void> {
    setSendingPhoneOtp(true);

    const { error, data } = await postAuthJson("/api/auth/phone-otp/send", {
      phone: form.phone,
      email: form.email.trim(),
    });

    setSendingPhoneOtp(false);

    if (error || typeof data.challengeToken !== "string") {
      applyServerErrors(error ?? "Could not send the OTP. Please try again.", data);
      return;
    }

    setPhoneChallenge(data.challengeToken);
    setPhoneOtpSent(true);
  }

  async function handleSendOtp() {
    setSubmitError("");
    setOtpError("");
    setPhoneOtpError("");
    const validationErrors = validateForm();

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    // Check email AND phone together first, before any OTP is sent or account made.
    setSendingOtp(true);
    const availability = await postAuthJson("/api/auth/check-availability", {
      email: form.email.trim(),
      phone: form.phone,
    });
    setSendingOtp(false);

    if (availability.error) {
      applyServerErrors(availability.error, availability.data);
      return;
    }

    // Only +91 numbers can be texted (Fast2SMS); other countries go straight on.
    if (!form.phone.startsWith("+91")) {
      await createAccount();
      return;
    }

    // Phone already verified a moment ago: don't text again, just retry.
    if (phoneProof && phoneProof.phone === form.phone) {
      await createAccount(phoneProof.token);
      return;
    }

    await sendPhoneOtp();
  }

  async function handleResendPhoneOtp() {
    setPhoneOtpError("");
    setSubmitError("");
    await sendPhoneOtp();
  }

  async function handleVerifyPhoneOtp() {
    setPhoneOtpError("");
    setSubmitError("");

    if (!form.phoneOtp.trim()) {
      setPhoneOtpError("Enter the code sent to your phone");
      return;
    }

    setVerifyingPhone(true);

    const { error, data } = await postAuthJson("/api/auth/phone-otp/verify", {
      challengeToken: phoneChallenge,
      code: form.phoneOtp.trim(),
    });

    if (error || typeof data.verifiedToken !== "string") {
      setVerifyingPhone(false);
      setPhoneOtpError(error ?? "Could not verify the code. Please try again.");
      return;
    }

    const token = data.verifiedToken;
    setPhoneProof({ phone: form.phone, token });

    // On success the email-code step takes over; on failure the form unlocks so
    // it can be fixed and retried (the verified phone is remembered above).
    await createAccount(token);
    setVerifyingPhone(false);
    setPhoneOtpSent(false);
  }

  async function handleResendOtp() {
    setOtpError("");
    setSendingOtp(true);

    const error = await postAuth("/api/auth/resend-code", { email: form.email.trim() });

    setSendingOtp(false);

    if (error) {
      setOtpError(error);
    }
  }

  async function handleVerifyOtp() {
    setOtpError("");

    if (!form.otp.trim()) {
      setOtpError("Enter the code sent to your email");
      return;
    }

    setVerifying(true);

    const error = await postAuth("/api/auth/confirm", {
      email: form.email.trim(),
      code: form.otp.trim(),
    });

    setVerifying(false);

    if (error) {
      setOtpError(error);
      return;
    }

    setVerified(true);
  }

  function handleContinueToLogin(e: React.FormEvent) {
    e.preventDefault();
    router.push("/login");
  }

  return {
    form,
    errors,

    submitError,
    otpError,
    phoneOtpError,

    showPassword,
    showConfirmPassword,

    otpSent,
    sendingOtp,
    verifying,
    verified,

    phoneOtpSent,
    sendingPhoneOtp,
    verifyingPhone,
    handleResendPhoneOtp,
    handleVerifyPhoneOtp,

    updateField,
    handleSendOtp,
    handleResendOtp,
    handleVerifyOtp,
    handleContinueToLogin,

    setShowPassword,
    setShowConfirmPassword,
  };
}
