export interface SocialLinkItem {
  label: string;
  href: string;
  platform: 'linkedin' | 'x' | 'instagram';
}

export interface SiteConfig {
  appName: string;
  contact: {
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
    address: string | null;
  };
  socialLinks: SocialLinkItem[];
}

export function formatWhatsappHref(whatsappNumber: string): string | null {
  const digits = whatsappNumber.replace(/\D/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : null;
}

function cleanOptionalValue(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function cleanSafeExternalUrl(value: string | undefined): string | null {
  const trimmed = cleanOptionalValue(value);
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getSiteConfig(): SiteConfig {
  const appName = cleanOptionalValue(process.env.NEXT_PUBLIC_APP_NAME) ?? 'HMS Health';
  const email = cleanOptionalValue(process.env.NEXT_PUBLIC_SUPPORT_EMAIL);
  const phone = cleanOptionalValue(process.env.NEXT_PUBLIC_SUPPORT_PHONE);
  const whatsapp = cleanOptionalValue(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP);
  const address = cleanOptionalValue(process.env.NEXT_PUBLIC_SUPPORT_ADDRESS);

  const socialCandidates: Array<{
    label: string;
    platform: SocialLinkItem['platform'];
    rawUrl: string | undefined;
  }> = [
    { label: 'LinkedIn', platform: 'linkedin', rawUrl: process.env.NEXT_PUBLIC_SOCIAL_LINKEDIN },
    { label: 'X', platform: 'x', rawUrl: process.env.NEXT_PUBLIC_SOCIAL_X },
    { label: 'Instagram', platform: 'instagram', rawUrl: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM },
  ];

  const socialLinks: SocialLinkItem[] = [];
  for (const candidate of socialCandidates) {
    const safeHref = cleanSafeExternalUrl(candidate.rawUrl);
    if (safeHref) {
      socialLinks.push({
        label: candidate.label,
        platform: candidate.platform,
        href: safeHref,
      });
    }
  }

  return {
    appName,
    contact: {
      email,
      phone,
      whatsapp,
      address,
    },
    socialLinks,
  };
}
