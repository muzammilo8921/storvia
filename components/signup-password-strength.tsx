/**
 * Signup password strength meter (improve100 r3-070).
 *
 * The signup form only ever said "At least 8 characters." — a user typing
 * `password1` got the same lime hint as a strong passphrase, with no live
 * guidance to do better. This presentational meter scores the password as
 * it is typed (f.values.password updates on every keystroke via
 * useValidatedForm) and renders a 4-segment lime bar + one short tip.
 * It never blocks submit: the zod rule stays min-8 (lib/validation.ts
 * passwordSchema); this is guidance only, so no one is locked out by a
 * stricter client rule than the server's.
 *
 * Styles live in app/signup/signup-white.css (.pw-meter*), scoped under
 * .signup-white, so login/forgot/panels are untouched.
 */

export type PasswordStrength = {
  /** 0 = empty/too short … 4 = strong. */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tip: string;
};

const COMMON = [
  'password', '123456', 'qwerty', 'letmein', 'admin', 'welcome',
  'storvia', 'iloveyou', 'abc123', '111111', '000000', 'pakistan',
];

/** Pure scorer, exported so it can be unit-checked without rendering. */
export function scorePassword(pw: string): PasswordStrength {
  if (!pw) return {score: 0, label: '', tip: ''};
  const lower = pw.toLowerCase();
  const classes =
    Number(/[a-z]/.test(pw)) + Number(/[A-Z]/.test(pw)) +
    Number(/\d/.test(pw)) + Number(/[^A-Za-z0-9]/.test(pw));
  const repeated = /(.)\1{2,}/.test(pw); // aaa, 111, !!!
  const sequence = /(?:abc|bcd|cde|def|123|234|345|456|567|678|789|qwe|wer|asd|zxc)/.test(lower);
  const common = COMMON.some(c => lower.includes(c));

  let points = 0;
  if (pw.length >= 8) points++;
  if (pw.length >= 12) points++;
  if (pw.length >= 16) points++; // long passphrase beats short complexity
  if (classes >= 3) points++;
  if (classes === 4 && pw.length >= 10) points++;
  if (common || repeated || sequence) points = Math.min(points, 1);
  if (pw.length < 8) points = Math.min(points, 1);

  const score = Math.max(pw.length ? 1 : 0, Math.min(4, points)) as PasswordStrength['score'];
  const labels = ['', 'Kamzor', 'Theek hai', 'Acha', 'Mazboot'];
  const tip =
    pw.length < 8 ? `Abhi ${8 - pw.length} character aur likhein.`
    : common ? 'Aam lafz na rakhein — apni koi khaas si line rakhein.'
    : repeated || sequence ? 'abc ya 123 jaisi tartib aur dohraaye haroof na rakhein.'
    : score < 3 && pw.length < 12 ? 'Lamba password mazboot hota hai — 12+ characters best hain.'
    : score < 4 ? 'Mazboot karne ke liye symbol ya bara harf add karein.'
    : 'Ye mazboot password hai.';
  return {score, label: labels[score], tip};
}

export function SignupPasswordStrength({password}: {password: string}) {
  const {score, label, tip} = scorePassword(password ?? '');
  if (!password) return null;
  return (
    <div className="pw-meter" data-score={score}>
      <div
        className="pw-meter-track"
        role="meter"
        aria-label="Password ki mazbooti"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={score}
        aria-valuetext={label}
      >
        {[1, 2, 3, 4].map(i => (
          <span key={i} className={i <= score ? 'pw-seg on' : 'pw-seg'} />
        ))}
      </div>
      <p className="pw-meter-text" aria-live="polite">
        <strong>{label}</strong>
        {tip ? <> · {tip}</> : null}
      </p>
    </div>
  );
}
