export const PASSWORD_RULE_TEXT =
  'Mínimo 6 caracteres, con al menos una mayúscula, una minúscula y un número.';

export function validatePassword(password: string): string | null {
  const value = String(password ?? '');
  if (value.length < 6) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (!/[A-Z]/.test(value)) {
    return 'La contraseña debe incluir al menos una letra mayúscula.';
  }
  if (!/[a-z]/.test(value)) {
    return 'La contraseña debe incluir al menos una letra minúscula.';
  }
  if (!/\d/.test(value)) {
    return 'La contraseña debe incluir al menos un número.';
  }
  return null;
}

export function generateSecurePassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;

  const chars = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
  ];

  for (let i = chars.length; i < 10; i++) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }

  // Shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}
