import { validatePassword } from '@/lib/password';

export const PREFERRED_DAYS = [
  'Lunes',
  'Miercoles',
  'Viernes',
  'Cualquiera de los tres',
] as const;

export const PREFERRED_SCHEDULES = [
  'Mañana (de 10:00 a 12:00 hs.)',
  'Tarde (de 14:00 a 16:00 hs.)',
  'Tarde (de 18:00 a 20:00 hs.)',
  'Cualquiera de los tres',
] as const;

export const SAN_JUAN_DEPARTMENTS = [
  '25 de Mayo',
  '9 de Julio',
  'Albardón',
  'Angaco',
  'Calingasta',
  'Capital',
  'Caucete',
  'Chimbas',
  'Iglesia',
  'Jáchal',
  'Pocito',
  'Rawson',
  'Rivadavia',
  'San Martín',
  'Santa Lucía',
  'Sarmiento',
  'Ullum',
  'Valle Fértil',
  'Zonda',
] as const;

export const YES_NO_OPTIONS = ['Si', 'No'] as const;

export const REFERRAL_SOURCES = [
  'Redes sociales',
  'Medios de comunicación tradicionales',
  'Web',
  'Comentarios de personas cercanas',
  'Comentarios de egresados de este curso',
] as const;

export interface RegistrationFormData {
  cohortId?: string;
  preferredDay: string;
  preferredSchedule: string;
  fullName: string;
  email: string;
  dni: string;
  age: string;
  phone: string;
  department: string;
  locality: string;
  studyPlace: string;
  isWorking: string;
  hasDeviceInternet: string;
  hasDigitalSkills: string;
  hasAiKnowledge: string;
  referralSource: string;
  password: string;
}

export function validateRegistrationData(
  data: Partial<RegistrationFormData>,
  options: { requirePassword?: boolean } = { requirePassword: true }
): string | null {
  if (!PREFERRED_DAYS.includes(data.preferredDay as (typeof PREFERRED_DAYS)[number])) {
    return 'Seleccioná el día de la semana que preferís para cursar las horas sincrónicas.';
  }

  if (
    !PREFERRED_SCHEDULES.includes(
      data.preferredSchedule as (typeof PREFERRED_SCHEDULES)[number]
    )
  ) {
    return 'Seleccioná el horario que preferirías para cursar las horas sincrónicas.';
  }

  const fullName = (data.fullName ?? '').trim();
  if (fullName.length < 2) {
    return 'Ingresá tu Nombre y Apellido (al menos 2 caracteres).';
  }

  const email = (data.email ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Ingresá un correo electrónico válido.';
  }

  const dni = (data.dni ?? '').trim();
  if (!/^\d{6,12}$/.test(dni)) {
    return 'Ingresá tu DNI o Identificación usando solo números, sin puntos ni espacios.';
  }

  const age = (data.age ?? '').trim();
  if (!/^\d{2}$/.test(age) || Number(age) < 16) {
    return 'Ingresá tu edad con dos dígitos numéricos (debe ser mayor o igual a 16 años).';
  }

  const phone = (data.phone ?? '').trim();
  if (!/^\d{10}$/.test(phone)) {
    return 'Ingresá tu teléfono con exactamente 10 dígitos numéricos, sin espacios ni puntos (ej: 2644123456).';
  }

  if (
    !SAN_JUAN_DEPARTMENTS.includes(
      data.department as (typeof SAN_JUAN_DEPARTMENTS)[number]
    )
  ) {
    return 'Seleccioná el departamento en el que vivís.';
  }

  if (!(data.locality ?? '').trim()) {
    return 'Ingresá la localidad, zona o barrio donde vivís.';
  }

  if (!(data.studyPlace ?? '').trim()) {
    return 'Indicá dónde estudiás actualmente (o escribí NO si no estudiás).';
  }

  if (!YES_NO_OPTIONS.includes(data.isWorking as (typeof YES_NO_OPTIONS)[number])) {
    return 'Indicá si trabajás actualmente.';
  }

  if (
    !YES_NO_OPTIONS.includes(
      data.hasDeviceInternet as (typeof YES_NO_OPTIONS)[number]
    )
  ) {
    return 'Indicá si disponés de dispositivos electrónicos con acceso a internet.';
  }

  if (
    !YES_NO_OPTIONS.includes(
      data.hasDigitalSkills as (typeof YES_NO_OPTIONS)[number]
    )
  ) {
    return 'Indicá si disponés de habilidades en el uso de herramientas tecnológicas.';
  }

  if (
    !YES_NO_OPTIONS.includes(
      data.hasAiKnowledge as (typeof YES_NO_OPTIONS)[number]
    )
  ) {
    return 'Indicá si poseés conocimientos en IA y disposición para adquirir mayor conocimiento.';
  }

  if (
    !REFERRAL_SOURCES.includes(
      data.referralSource as (typeof REFERRAL_SOURCES)[number]
    )
  ) {
    return 'Seleccioná cómo te enteraste del curso.';
  }

  if (options.requirePassword !== false) {
    const pwdError = validatePassword(data.password ?? '');
    if (pwdError) {
      return pwdError;
    }
  }

  return null;
}

export function buildUserMetadata(data: RegistrationFormData) {
  return {
    full_name: data.fullName.trim(),
    role: 'alumno',
    ...(data.cohortId ? { cohort_id: data.cohortId } : {}),
    preferred_day: data.preferredDay,
    preferred_schedule: data.preferredSchedule,
    dni: data.dni.trim(),
    age: data.age.trim(),
    phone: data.phone.trim(),
    department: data.department,
    locality: data.locality.trim(),
    study_place: data.studyPlace.trim(),
    is_working: data.isWorking,
    has_device_internet: data.hasDeviceInternet,
    has_digital_skills: data.hasDigitalSkills,
    has_ai_knowledge: data.hasAiKnowledge,
    referral_source: data.referralSource,
  };
}
