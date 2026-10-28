import Link from "next/link";

export function PrivacyNotice() {
  return (
    <p className="mt-4 max-w-prose text-sm leading-relaxed text-ink-soft">
      Henkilötietojasi käsitellään yhteydenottosi tai ajanvarauksesi hoitamiseksi. Lue lisää{" "}
      <Link href="/tietosuoja" className="link-underline">
        tietosuojaselosteestamme
      </Link>
      .
    </p>
  );
}
