import { ErrorBar } from "@molcrafts/ui/react-error";
import { ui } from "@/lib/ui-tokens";
/**
 * Sign in (L15): the molab mark, "Sign in to <host>", two fields, one
 * full-width button that says what it does, the server's message under the
 * password when it fails, and the real command that resets a password.
 */

import {
  Button,
  Field,
  Input,
  makeStyles,
  Spinner,
  Title2,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import { EyeOffRegular, EyeRegular } from "@fluentui/react-icons";
import { type FormEvent, type JSX, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/app/auth/AuthContext";
import { ProductMark } from "@/app/shell/ProductMark";

const useStyles = makeStyles({
  bar: {
    height: ui.row.large,
    display: "flex",
    alignItems: "center",
    paddingInline: tokens.spacingHorizontalM,
  },
  page: {
    display: "grid",
    minHeight: `calc(${ui.viewport.height} - ${ui.row.large})`,
    placeItems: "center",
    padding: tokens.spacingHorizontalL,
  },
  form: { display: "grid", width: `min(100%, ${ui.measure.form})`, gap: tokens.spacingVerticalL },
  fields: { display: "grid", gap: tokens.spacingVerticalM },
});

/** Default username matches CLI ``molab auth login`` bootstrap. */
const DEFAULT_USERNAME = "admin";
const PAGE_TITLE = "Sign in · molab";

export function LoginPage(): JSX.Element {
  const styles = useStyles();
  const { login, enabled, authenticated, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/";

  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const passwordRef = useRef<HTMLInputElement | null>(null);

  // The tab says where you are; the shell's title comes back on the way out.
  useEffect(() => {
    const previous = document.title;
    document.title = PAGE_TITLE;
    return () => {
      document.title = previous;
    };
  }, []);

  // Auth off or already in — on to where the user was going.
  useEffect(() => {
    if (loading) return;
    if (!enabled || authenticated) {
      navigate(next, { replace: true });
    }
  }, [loading, enabled, authenticated, navigate, next]);

  const onSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      navigate(next, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in");
      // The password is what is usually wrong: select it for retyping.
      requestAnimationFrame(() => passwordRef.current?.select());
    } finally {
      setSubmitting(false);
    }
  };

  const host = typeof window === "undefined" ? "" : window.location.host;

  return (
    <>
      <header className={styles.bar}>
        <ProductMark />
      </header>
      <main className={styles.page}>
        <div className={styles.form}>
          <header>
            <Title2 as="h1">Sign in</Title2>
            {host && (
              <p>
                to <code>{host}</code>
              </p>
            )}
          </header>
          <form className={styles.fields} onSubmit={onSubmit} noValidate>
            <Field label="Username" required>
              <Input
                appearance="underline"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(_, d) => setUsername(d.value)}
              />
            </Field>
            <Field label="Password" required>
              <Input
                appearance="underline"
                ref={passwordRef}
                name="password"
                type={shown ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(_, d) => setPassword(d.value)}
                contentAfter={
                  <Tooltip content={shown ? "Hide password" : "Show password"} relationship="label">
                    <Button
                      type="button"
                      appearance="transparent"
                      icon={shown ? <EyeOffRegular /> : <EyeRegular />}
                      aria-label={shown ? "Hide password" : "Show password"}
                      onClick={() => setShown(!shown)}
                    />
                  </Tooltip>
                }
              />
            </Field>
            <Button
              appearance="primary"
              type="submit"
              disabled={submitting}
              icon={submitting ? <Spinner size="tiny" /> : undefined}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </Button>
            {error && <ErrorBar sentence="Could not sign in." detail={error} />}
          </form>
          <p>
            Forgot the password? An admin resets it with{" "}
            <code>molab auth users passwd &lt;name&gt;</code>.
          </p>
        </div>
      </main>
    </>
  );
}
