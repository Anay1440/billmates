import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrCodeSvg({
  value,
  label = "Invitation QR code",
}: {
  value: string;
  label?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(value, {
      margin: 2,
      width: 200,
      color: {
        dark: "#111827",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (!dataUrl) {
    return (
      <div className="flex h-[180px] w-[180px] items-center justify-center rounded-xl border border-[var(--bm-border)] bg-white text-xs text-neutral-500">
        Generating QR…
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={label}
      width={180}
      height={180}
      className="rounded-xl border border-[var(--bm-border)] bg-white p-1"
    />
  );
}
