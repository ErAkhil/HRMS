"use client";

import { useEffect, useState, useTransition } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { resendSignupCode, startSignup, verifySignup } from "@/lib/actions/register";
import { DetailsStep, type SignupDetails } from "./details-step";
import { CodeStep } from "./code-step";
import { Steps } from "./form-bits";

const EMPTY: SignupDetails = { companyName: "", firstName: "", lastName: "", email: "", password: "" };

export function RegisterCompanyForm() {
  const router = useRouter();
  const [details, setDetails] = useState<SignupDetails>(EMPTY);
  const [step, setStep] = useState<"details" | "code">("details");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Ties the code to this sign-up: the server accepts it only together with this.
  const [token, setToken] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [pending, startTransition] = useTransition();
  const [resending, startResend] = useTransition();

  useEffect(() => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (timezone) setDetails((d) => ({ ...d, timezone }));
  }, []);

  function sendCode() {
    setError("");
    setNotice("");
    startTransition(async () => {
      const res = await startSignup(details);
      if (!res.ok) { setError(res.error); return; }
      setToken(res.token);
      setResendAt(Date.now() + res.resendAfterSeconds * 1000);
      setStep("code");
    });
  }

  function resend() {
    setError("");
    setNotice("");
    startResend(async () => {
      const res = await resendSignupCode({ email: details.email, token });
      if (!res.ok) { setError(res.error); return; }
      setResendAt(Date.now() + res.resendAfterSeconds * 1000);
      setNotice("If a code can be sent, a new one is on its way. The old one no longer works.");
    });
  }

  function verify(code: string) {
    setError("");
    setNotice("");
    startTransition(async () => {
      const res = await verifySignup({ email: details.email, token, code });
      if (!res.ok) { setError(res.error); return; }
      const signedIn = await signIn("credentials", { email: details.email, password: details.password, redirect: false });
      if (signedIn?.error) {
        router.push("/login");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    });
  }

  return (
    <div>
      <Steps current={step === "details" ? 0 : 1} />

      {step === "details" ? (
        <DetailsStep value={details} onChange={setDetails} onSubmit={sendCode} pending={pending} error={error} />
      ) : (
        <CodeStep
          email={details.email.trim().toLowerCase()}
          pending={pending}
          error={error}
          notice={notice}
          resendAt={resendAt}
          resending={resending}
          onVerify={verify}
          onResend={resend}
          onBack={() => { setError(""); setNotice(""); setStep("details"); }}
        />
      )}
    </div>
  );
}
