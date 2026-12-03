import Image from 'next/image';
import Link from 'next/link';

export default function Brand({ href = '/', compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link className={`brand${compact ? ' brand-compact' : ''}`} href={href} aria-label="Mirova home">
      <Image src="/mirova-logo.svg" alt="" width={40} height={40} priority />
      <span>Mirova</span>
    </Link>
  );
}
