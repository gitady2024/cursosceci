'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { postBoardActivity } from '@/lib/announcements';
import type {
  Course,
  CourseModule,
  Profile,
  Resource,
  WorkspaceRoom,
} from '@/types/database';
import {
  BellRing,
  BookOpen,
  Calendar,
  CalendarPlus,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Mail,
  Monitor,
  Pencil,
  Plus,
  Power,
  Trash2,
  User,
  Video,
} from 'lucide-react';

const CLASS_TIME_SLOTS = [
  { label: '10:00 a 12:00 hs.', time: '10:00' },
  { label: '14:00 a 16:00 hs.', time: '14:00' },
  { label: '18:00 a 20:00 hs.', time: '18:00' },
] as const;

function addDaysToDateInput(dateStr: string, days: number): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function buildIsoFromDateAndTime(dateStr: string, timeStr: string): string {
  return new Date(`${dateStr}T${timeStr}:00`).toISOString();
}

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ClassworkManager({
  profile,
  course,
  cohortId = null,
  initialModules,
  resources,
  initialRooms = [],
  teachers = [],
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  initialModules: CourseModule[];
  resources: Resource[];
  initialRooms?: WorkspaceRoom[];
  teachers?: Profile[];
}) {
  const isCoord = profile.role === 'coordinacion';
  const isTeacher = profile.role === 'profesor';
  const canCreate = isCoord || isTeacher;

  const [modules, setModules] = useState<CourseModule[]>(initialModules);
  const [localResources, setLocalResources] = useState<Resource[]>(resources);
  const [rooms, setRooms] = useState<WorkspaceRoom[]>(initialRooms);

  // Single module creation form
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [classDate, setClassDate] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState(
    isTeacher ? profile.id : ''
  );
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [notifyStudents, setNotifyStudents] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Workspace rooms manager (Coordinacion)
  const [showRoomsPanel, setShowRoomsPanel] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomEmail, setNewRoomEmail] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Cohort 2-class scheduler (Coordinacion)
  const [showScheduler, setShowScheduler] = useState(false);
  const [schedTeacherId, setSchedTeacherId] = useState('');
  const [schedDate1, setSchedDate1] = useState('');
  const [schedTime, setSchedTime] = useState<string>('10:00');
  const [schedRoomId, setSchedRoomId] = useState('');
  const [schedMeet1, setSchedMeet1] = useState('');
  const [schedMeet2, setSchedMeet2] = useState('');
  const [schedTitle1, setSchedTitle1] = useState('Clase 1 — En vivo');
  const [schedTitle2, setSchedTitle2] = useState('Clase 2 — En vivo');
  const [autoGenerateMeet, setAutoGenerateMeet] = useState(true);
  const [schedSaving, setSchedSaving] = useState(false);
  const [schedError, setSchedError] = useState<string | null>(null);

  // Filtering & feedback
  const [teacherFilter, setTeacherFilter] = useState<string>('all');
  const [notifiedId, setNotifiedId] = useState<string | null>(null);
  const [copiedWhatsappId, setCopiedWhatsappId] = useState<string | null>(null);
  const [generatingMeetId, setGeneratingMeetId] = useState<string | null>(null);
  const [collectingRecId, setCollectingRecId] = useState<string | null>(null);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [editingModId, setEditingModId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editClassDate, setEditClassDate] = useState('');
  const [editMeetingUrl, setEditMeetingUrl] = useState('');
  const [editTeacherId, setEditTeacherId] = useState('');
  const [editRoomId, setEditRoomId] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [moduleFeedback, setModuleFeedback] = useState<{
    id: string;
    text: string;
    isError?: boolean;
  } | null>(null);

  const activeRooms = useMemo(
    () => rooms.filter((r) => r.is_active),
    [rooms]
  );

  const schedDate2 = useMemo(
    () => addDaysToDateInput(schedDate1, 7),
    [schedDate1]
  );

  // Check which rooms are already occupied for the scheduler's chosen dates/time
  const occupiedRoomIds = useMemo(() => {
    if (!schedDate1 || !schedTime) return new Set<string>();
    const iso1 = buildIsoFromDateAndTime(schedDate1, schedTime);
    const iso2 = schedDate2 ? buildIsoFromDateAndTime(schedDate2, schedTime) : '';
    const occupied = new Set<string>();
    for (const mod of modules) {
      if (!mod.workspace_room_id || !mod.class_date) continue;
      const modTime = new Date(mod.class_date).getTime();
      if (
        modTime === new Date(iso1).getTime() ||
        (iso2 && modTime === new Date(iso2).getTime())
      ) {
        occupied.add(mod.workspace_room_id);
      }
    }
    return occupied;
  }, [modules, schedDate1, schedDate2, schedTime]);

  const visibleModules = useMemo(() => {
    if (!isCoord || teacherFilter === 'all') return modules;
    if (teacherFilter === 'general') {
      return modules.filter((m) => !m.teacher_id);
    }
    return modules.filter((m) => m.teacher_id === teacherFilter);
  }, [modules, isCoord, teacherFilter]);

  async function sendScopedNotification({
    courseId,
    teacherId,
    title: notifTitle,
    message,
  }: {
    courseId: string;
    teacherId: string | null | undefined;
    title: string;
    message: string;
  }) {
    const supabase = createClient();
    if (teacherId) {
      await supabase.rpc('notify_teacher_students', {
        p_course_id: courseId,
        p_cohort_id: cohortId,
        p_teacher_id: teacherId,
        p_type: 'class_date',
        p_title: notifTitle,
        p_message: message,
        p_link_url: '/campus/clases',
      });
    } else {
      await supabase.rpc('notify_course_students', {
        p_course_id: courseId,
        p_type: 'class_date',
        p_title: notifTitle,
        p_message: message,
        p_link_url: '/campus/clases',
      });
    }
  }

  async function handleCreateModule(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    setSaving(true);
    setFormError(null);

    const effectiveTeacherId = isTeacher
      ? profile.id
      : selectedTeacherId || null;
    const effectiveRoomId = isCoord ? selectedRoomId || null : null;

    const supabase = createClient();
    const { data, error } = await supabase
      .from('modules')
      .insert({
        course_id: course.id,
        cohort_id: cohortId,
        teacher_id: effectiveTeacherId,
        workspace_room_id: effectiveRoomId,
        title: title.trim(),
        description: description.trim() || null,
        order_index: modules.length + 1,
        class_date: classDate ? new Date(classDate).toISOString() : null,
        meeting_url: meetingUrl.trim() || null,
        created_by: profile.id,
      })
      .select('*, workspace_rooms(*), teacher:teacher_id(id, full_name, email)')
      .single<CourseModule>();

    if (error) {
      setFormError(
        error.code === '23505'
          ? 'Esa sala Workspace ya está ocupada en esa fecha y horario.'
          : error.message
      );
      setSaving(false);
      return;
    }

    if (data) {
      if (notifyStudents && data.class_date) {
        const formatted = new Date(data.class_date).toLocaleDateString('es-AR', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        await sendScopedNotification({
          courseId: course.id,
          teacherId: effectiveTeacherId,
          title: `Nueva clase programada: ${data.title}`,
          message: `Fecha confirmada: ${formatted}. Revisá el acceso en Trabajo de clase.`,
        });
      }

      if (!effectiveTeacherId) {
        await postBoardActivity(supabase, {
          courseId: course.id,
          cohortId,
          authorId: profile.id,
          title: `Nueva actividad / clase: ${data.title}`,
          body: data.class_date
            ? `Se programó "${data.title}" para el ${new Date(data.class_date).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}. Revisala en Trabajo de clase.`
            : `Se agregó "${data.title}" en Trabajo de clase.${data.description ? ` ${data.description}` : ''}`,
          category: 'clase',
        });
      }

      setModules((prev) => [...prev, data]);
      setTitle('');
      setDescription('');
      setClassDate('');
      setMeetingUrl('');
      setSelectedRoomId('');
      setShowForm(false);
    }
    setSaving(false);
  }

  async function handleScheduleTwoClasses(e: React.FormEvent) {
    e.preventDefault();
    if (!course || !schedTeacherId || !schedDate1 || !schedTime) return;
    if (schedRoomId && occupiedRoomIds.has(schedRoomId)) {
      setSchedError('La sala seleccionada ya está ocupada en esa fecha y hora.');
      return;
    }

    setSchedSaving(true);
    setSchedError(null);

    const iso1 = buildIsoFromDateAndTime(schedDate1, schedTime);
    const iso2 = buildIsoFromDateAndTime(schedDate2, schedTime);

    const supabase = createClient();
    const rows = [
      {
        course_id: course.id,
        cohort_id: cohortId,
        teacher_id: schedTeacherId,
        workspace_room_id: schedRoomId || null,
        class_number: 1,
        duration_minutes: 120,
        title: schedTitle1.trim() || 'Clase 1 — En vivo',
        description: `Clase sincrónica 1 (${schedTime} hs, 120 min).`,
        order_index: modules.length + 1,
        class_date: iso1,
        meeting_url: schedMeet1.trim() || null,
        created_by: profile.id,
      },
      {
        course_id: course.id,
        cohort_id: cohortId,
        teacher_id: schedTeacherId,
        workspace_room_id: schedRoomId || null,
        class_number: 2,
        duration_minutes: 120,
        title: schedTitle2.trim() || 'Clase 2 — En vivo',
        description: `Clase sincrónica 2 (${schedTime} hs, 120 min).`,
        order_index: modules.length + 2,
        class_date: iso2,
        meeting_url: schedMeet2.trim() || null,
        created_by: profile.id,
      },
    ];

    const { data, error } = await supabase
      .from('modules')
      .insert(rows)
      .select('*, workspace_rooms(*), teacher:teacher_id(id, full_name, email)')
      .returns<CourseModule[]>();

    if (error) {
      setSchedError(
        error.code === '23505'
          ? 'La sala elegida ya tiene otra clase asignada en ese horario.'
          : error.message
      );
      setSchedSaving(false);
      return;
    }

    if (data && data.length > 0) {
      let createdModules = data;

      if (autoGenerateMeet && schedRoomId && (!schedMeet1.trim() || !schedMeet2.trim())) {
        try {
          const res = await fetch('/api/workspace/generate-meet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              moduleIds: data
                .filter((m) => !m.meeting_url)
                .map((m) => m.id),
            }),
          });
          const json = (await res.json()) as {
            updated?: Array<{
              id: string;
              meeting_url: string;
              google_event_id: string;
            }>;
            errors?: Array<{ id: string; error: string }>;
            error?: string;
          };

          if (json.updated && json.updated.length > 0) {
            const byId = new Map(json.updated.map((u) => [u.id, u]));
            createdModules = data.map((m) => {
              const u = byId.get(m.id);
              return u
                ? {
                    ...m,
                    meeting_url: u.meeting_url,
                    google_event_id: u.google_event_id,
                  }
                : m;
            });
          }

          if (!res.ok || (json.errors && json.errors.length > 0)) {
            setSchedError(
              json.error ||
                json.errors?.[0]?.error ||
                'Las clases se crearon, pero no se pudo generar el link de Meet automáticamente.'
            );
          }
        } catch {
          setSchedError(
            'Las clases se crearon, pero falló la conexión al generar Meet.'
          );
        }
      }

      setModules((prev) => [...prev, ...createdModules]);
      setSchedTeacherId('');
      setSchedRoomId('');
      setSchedMeet1('');
      setSchedMeet2('');
      setShowScheduler(false);
    }
    setSchedSaving(false);
  }

  async function handleAddRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!newRoomName.trim() || !newRoomEmail.trim()) return;
    setSavingRoom(true);
    setRoomError(null);

    const supabase = createClient();
    const { data, error } = await supabase
      .from('workspace_rooms')
      .insert({
        name: newRoomName.trim(),
        workspace_email: newRoomEmail.trim().toLowerCase(),
        is_active: true,
      })
      .select('*')
      .single<WorkspaceRoom>();

    if (error) {
      setRoomError(
        error.code === '23505'
          ? 'Ese correo de sala Workspace ya está registrado.'
          : error.message
      );
      setSavingRoom(false);
      return;
    }

    if (data) {
      setRooms((prev) =>
        [...prev, data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewRoomName('');
      setNewRoomEmail('');
    }
    setSavingRoom(false);
  }

  async function handleToggleRoom(room: WorkspaceRoom) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('workspace_rooms')
      .update({ is_active: !room.is_active })
      .eq('id', room.id)
      .select('*')
      .single<WorkspaceRoom>();

    if (!error && data) {
      setRooms((prev) => prev.map((r) => (r.id === room.id ? data : r)));
    }
  }

  async function handleDeleteRoom(roomId: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from('workspace_rooms')
      .delete()
      .eq('id', roomId);
    if (!error) {
      setRooms((prev) => prev.filter((r) => r.id !== roomId));
    }
  }

  async function handleNotifyClassDate(mod: CourseModule) {
    if (!course) return;
    const supabase = createClient();
    const formatted = mod.class_date
      ? new Date(mod.class_date).toLocaleDateString('es-AR', {
          weekday: 'long',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Próximamente';

    await sendScopedNotification({
      courseId: course.id,
      teacherId: mod.teacher_id,
      title: `Recordatorio de clase: ${mod.title}`,
      message: `Fecha y horario: ${formatted}.`,
    });

    if (!mod.teacher_id) {
      await postBoardActivity(supabase, {
        courseId: course.id,
        cohortId,
        authorId: profile.id,
        title: `Recordatorio de clase: ${mod.title}`,
        body: `Fecha y horario: ${formatted}.`,
        category: 'clase',
      });
    }

    setNotifiedId(mod.id);
    setTimeout(() => setNotifiedId(null), 3000);
  }

  async function handleCopyWhatsapp(mod: CourseModule) {
    if (!mod.meeting_url) return;
    const datePart = mod.class_date
      ? new Date(mod.class_date).toLocaleDateString('es-AR', {
          weekday: 'long',
          day: '2-digit',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'próximamente';

    const msg = `¡Hola! Les comparto el enlace de Google Meet para nuestra clase *${mod.title}* (${datePart} hs):\n\n${mod.meeting_url}\n\nTambién lo tienen disponible en el campus en la sección *Trabajo de clase*. ¡Nos vemos!`;

    try {
      await navigator.clipboard.writeText(msg);
      setCopiedWhatsappId(mod.id);
      setTimeout(() => setCopiedWhatsappId(null), 2500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  }

  async function handleGenerateMeet(modId: string) {
    setGeneratingMeetId(modId);
    setModuleFeedback(null);
    try {
      const res = await fetch('/api/workspace/generate-meet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleIds: [modId] }),
      });
      const json = (await res.json()) as {
        updated?: Array<{
          id: string;
          meeting_url: string;
          google_event_id: string;
        }>;
        errors?: Array<{ id: string; error: string }>;
        error?: string;
      };

      const item = json.updated?.[0];
      if (res.ok && item) {
        setModules((prev) =>
          prev.map((m) =>
            m.id === modId
              ? {
                  ...m,
                  meeting_url: item.meeting_url,
                  google_event_id: item.google_event_id,
                }
              : m
          )
        );
        setModuleFeedback({
          id: modId,
          text: 'Link de Google Meet generado y guardado.',
        });
      } else {
        setModuleFeedback({
          id: modId,
          text:
            json.error ||
            json.errors?.[0]?.error ||
            'No se pudo generar el Meet.',
          isError: true,
        });
      }
    } catch {
      setModuleFeedback({
        id: modId,
        text: 'Error de red al generar el Meet.',
        isError: true,
      });
    } finally {
      setGeneratingMeetId(null);
    }
  }

  async function handleCollectRecording(modId: string) {
    setCollectingRecId(modId);
    setModuleFeedback(null);
    try {
      const res = await fetch('/api/workspace/collect-recording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleId: modId }),
      });
      const json = (await res.json()) as {
        found?: boolean;
        message?: string;
        resource?: Resource;
        error?: string;
      };

      if (!res.ok) {
        setModuleFeedback({
          id: modId,
          text: json.error || 'Error buscando la grabación.',
          isError: true,
        });
      } else if (!json.found) {
        setModules((prev) =>
          prev.map((m) =>
            m.id === modId ? { ...m, recording_status: 'not_found' } : m
          )
        );
        setModuleFeedback({
          id: modId,
          text: json.message || 'Grabación aún no disponible en Drive.',
          isError: true,
        });
      } else {
        setModules((prev) =>
          prev.map((m) =>
            m.id === modId ? { ...m, recording_status: 'published' } : m
          )
        );
        if (json.resource) {
          setLocalResources((prev) => [json.resource!, ...prev]);
        }
        setModuleFeedback({
          id: modId,
          text: 'Grabación archivada en Drive y publicada en Recursos.',
        });
      }
    } catch {
      setModuleFeedback({
        id: modId,
        text: 'Error de red al buscar la grabación.',
        isError: true,
      });
    } finally {
      setCollectingRecId(null);
    }
  }

  async function handleSendClassEmail(modId: string) {
    setSendingEmailId(modId);
    setModuleFeedback(null);
    try {
      const res = await fetch('/api/workspace/send-class-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleId: modId }),
      });
      const json = (await res.json()) as {
        sentCount?: number;
        failedCount?: number;
        totalStudents?: number;
        firstError?: string;
        error?: string;
      };

      if (!res.ok) {
        setModuleFeedback({
          id: modId,
          text: json.error || 'No se pudieron enviar los emails.',
          isError: true,
        });
      } else if ((json.totalStudents ?? 0) === 0) {
        setModuleFeedback({
          id: modId,
          text: 'No hay alumnos asignados a esta clase todavía.',
          isError: true,
        });
      } else if ((json.sentCount ?? 0) === 0 && (json.failedCount ?? 0) > 0) {
        setModuleFeedback({
          id: modId,
          text: `No se pudo enviar el email (${json.firstError ?? 'revisá que Gmail API esté habilitada en Google Cloud'}).`,
          isError: true,
        });
      } else {
        setModules((prev) =>
          prev.map((m) =>
            m.id === modId
              ? { ...m, reminder_48h_sent_at: new Date().toISOString() }
              : m
          )
        );
        setModuleFeedback({
          id: modId,
          text: `Emails enviados: ${json.sentCount ?? 0} de ${json.totalStudents ?? 0} alumnos.${json.failedCount ? ` (${json.failedCount} fallidos)` : ''}`,
        });
      }
    } catch {
      setModuleFeedback({
        id: modId,
        text: 'Error de red al enviar los emails.',
        isError: true,
      });
    } finally {
      setSendingEmailId(null);
    }
  }

  function startEditModule(mod: CourseModule) {
    setEditingModId(mod.id);
    setEditTitle(mod.title);
    setEditDescription(mod.description ?? '');
    setEditClassDate(toDatetimeLocal(mod.class_date));
    setEditMeetingUrl(mod.meeting_url ?? '');
    setEditTeacherId(mod.teacher_id ?? '');
    setEditRoomId(mod.workspace_room_id ?? '');
    setEditError(null);
  }

  async function handleUpdateModule(e: React.FormEvent, modId: string) {
    e.preventDefault();
    if (!editTitle.trim()) return;
    setEditSaving(true);
    setEditError(null);

    const supabase = createClient();
    const updatePayload: Record<string, unknown> = {
      title: editTitle.trim(),
      description: editDescription.trim() || null,
      class_date: editClassDate ? new Date(editClassDate).toISOString() : null,
      meeting_url: editMeetingUrl.trim() || null,
    };

    if (isCoord) {
      updatePayload.teacher_id = editTeacherId || null;
      updatePayload.workspace_room_id = editRoomId || null;
    }

    const { data, error } = await supabase
      .from('modules')
      .update(updatePayload)
      .eq('id', modId)
      .select('*, workspace_rooms(*), teacher:teacher_id(id, full_name, email)')
      .single<CourseModule>();

    if (error) {
      setEditError(
        error.code === '23505'
          ? 'Esa sala Workspace ya está ocupada en esa fecha y horario.'
          : error.message
      );
      setEditSaving(false);
      return;
    }

    if (data) {
      setModules((prev) => prev.map((m) => (m.id === modId ? data : m)));
      setEditingModId(null);
      setModuleFeedback({
        id: modId,
        text: 'Clase actualizada correctamente.',
      });
    }
    setEditSaving(false);
  }

  async function handleDeleteModule(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from('modules').delete().eq('id', id);
    if (!error) {
      setModules((prev) => prev.filter((m) => m.id !== id));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Trabajo de clase y Módulos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isCoord
              ? 'Cronograma de clases, asignación de Salas Workspace y links de Meet por profesor.'
              : 'Tus clases programadas, enlaces de reunión en vivo y materiales del curso.'}
          </p>
        </div>

        {canCreate && (
          <div className="flex flex-wrap items-center gap-2 self-start">
            {isCoord && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowRoomsPanel((s) => !s);
                    setShowScheduler(false);
                    setShowForm(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold px-3.5 py-2.5 text-sm cursor-pointer"
                >
                  <Monitor className="w-4 h-4 text-indigo-600" />
                  Salas Workspace ({activeRooms.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowScheduler((s) => !s);
                    setShowRoomsPanel(false);
                    setShowForm(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-3.5 py-2.5 text-sm cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Programar Clase 1 y 2
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setShowForm((s) => !s);
                setShowRoomsPanel(false);
                setShowScheduler(false);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nuevo módulo / clase
            </button>
          </div>
        )}
      </div>

      {/* Coordinacion: Workspace Rooms Manager */}
      {isCoord && showRoomsPanel && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-slate-900">
                Salas de Google Workspace ({activeRooms.length} activas)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Registrá entre 1 y 6+ cuentas reutilizables (ej.
                sala1@cursosceci.com). Se asignan por turno sin superposiciones.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddRoom}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nombre de sala
              </label>
              <input
                type="text"
                required
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="Ej: Sala 1"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Correo de Google Workspace
              </label>
              <input
                type="email"
                required
                value={newRoomEmail}
                onChange={(e) => setNewRoomEmail(e.target.value)}
                placeholder="sala1@cursosceci.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={savingRoom}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold px-4 py-2 text-sm cursor-pointer h-[38px]"
            >
              {savingRoom ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              Agregar sala
            </button>
          </form>

          {roomError && (
            <p className="text-xs text-red-600 font-medium">{roomError}</p>
          )}

          {rooms.length === 0 ? (
            <p className="text-xs text-slate-500">
              No hay salas Workspace cargadas todavía.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className={`flex items-center justify-between gap-2 p-3 rounded-xl border ${
                    room.is_active
                      ? 'border-slate-200 bg-slate-50/70'
                      : 'border-slate-200 bg-slate-100/70 opacity-65'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {room.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {room.workspace_email}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleRoom(room)}
                      title={room.is_active ? 'Desactivar sala' : 'Activar sala'}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        room.is_active
                          ? 'text-emerald-600 hover:bg-emerald-50'
                          : 'text-slate-400 hover:bg-slate-200'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoom(room.id)}
                      title="Eliminar sala"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Coordinacion: 2-class Cohort Scheduler */}
      {isCoord && showScheduler && (
        <form
          onSubmit={handleScheduleTwoClasses}
          className="bg-white rounded-2xl border border-indigo-200 p-6 shadow-xs space-y-4"
        >
          <div>
            <h2 className="font-semibold text-slate-900">
              Programar Clase 1 y Clase 2 para un profesor
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              La Clase 2 se programa automáticamente 7 días después en el mismo
              horario y sala. Solo los alumnos asignados a este profesor verán
              estas clases.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Profesor/a
              </label>
              <select
                required
                value={schedTeacherId}
                onChange={(e) => setSchedTeacherId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Seleccionar profesor...</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fecha Clase 1
              </label>
              <input
                type="date"
                required
                value={schedDate1}
                onChange={(e) => setSchedDate1(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              {schedDate2 && (
                <p className="text-[11px] text-indigo-600 mt-1">
                  Clase 2: {schedDate2.split('-').reverse().join('/')}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Horario (2 hs)
              </label>
              <select
                value={schedTime}
                onChange={(e) => setSchedTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {CLASS_TIME_SLOTS.map((slot) => (
                  <option key={slot.time} value={slot.time}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Sala Workspace
              </label>
              <select
                value={schedRoomId}
                onChange={(e) => setSchedRoomId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Sin sala asignada (manual)</option>
                {activeRooms.map((room) => {
                  const busy = occupiedRoomIds.has(room.id);
                  return (
                    <option key={room.id} value={room.id} disabled={busy}>
                      {room.name} ({room.workspace_email})
                      {busy ? ' — Ocupada' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título Clase 1
              </label>
              <input
                type="text"
                value={schedTitle1}
                onChange={(e) => setSchedTitle1(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título Clase 2
              </label>
              <input
                type="text"
                value={schedTitle2}
                onChange={(e) => setSchedTitle2(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link Meet Clase 1 (opcional, se automatiza en Etapa 2)
              </label>
              <input
                type="url"
                value={schedMeet1}
                onChange={(e) => setSchedMeet1(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link Meet Clase 2 (opcional)
              </label>
              <input
                type="url"
                value={schedMeet2}
                onChange={(e) => setSchedMeet2(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {schedError && (
            <p className="text-xs text-red-600 font-medium">{schedError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={autoGenerateMeet}
                onChange={(e) => setAutoGenerateMeet(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Generar links de Google Meet automáticamente (si tiene Sala asignada)
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowScheduler(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={schedSaving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
              >
                {schedSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                Crear Clase 1 y Clase 2
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Single module creation form */}
      {canCreate && showForm && (
        <form
          onSubmit={handleCreateModule}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Crear módulo o clase
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título del módulo / clase
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Módulo 1 — Fundamentos de IA Generativa"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fecha y hora de la clase (opcional)
              </label>
              <input
                type="datetime-local"
                min="2024-01-01T00:00"
                max="2099-12-31T23:59"
                value={classDate}
                onChange={(e) => setClassDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {isCoord && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Profesor asignado (opcional: vacío = visible para todo el curso)
                </label>
                <select
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Todo el curso (general)</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sala Workspace (opcional)
                </label>
                <select
                  value={selectedRoomId}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">Sin sala asignada</option>
                  {activeRooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name} ({room.workspace_email})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Enlace de la clase en vivo (Meet / Zoom)
              </label>
              <input
                type="url"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descripción
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Temas a tratar en esta clase..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {formError && (
            <p className="text-xs text-red-600 font-medium">{formError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyStudents}
                onChange={(e) => setNotifyStudents(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Avisar fecha de clase a los alumnos asignados
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Guardar módulo
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Coordinacion filter by teacher */}
      {isCoord && teachers.length > 0 && modules.length > 0 && (
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-600">
            Filtrar por profesor:
          </label>
          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-white"
          >
            <option value="all">Todos ({modules.length})</option>
            <option value="general">Generales del curso</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </select>
        </div>
      )}

      {visibleModules.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          Todavía no hay módulos o clases cargadas para mostrar.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleModules.map((mod) => {
            const modResources = localResources.filter(
              (r) => r.module_id === mod.id
            );

            return (
              <div
                key={mod.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs"
              >
                <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-blue-600" />
                      <h2 className="font-bold text-slate-900 text-lg">
                        {mod.title}
                      </h2>
                    </div>
                    {mod.description && (
                      <p className="text-sm text-slate-600 mt-1">
                        {mod.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2.5 mt-2.5 text-xs">
                      {mod.class_date && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-medium">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(mod.class_date).toLocaleDateString('es-AR', {
                            weekday: 'short',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                      {mod.teacher && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                          <User className="w-3.5 h-3.5" />
                          Profesor/a: {mod.teacher.full_name}
                        </span>
                      )}
                      {canCreate && mod.workspace_rooms && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                          <Video className="w-3.5 h-3.5" />
                          {mod.workspace_rooms.name} (
                          {mod.workspace_rooms.workspace_email})
                        </span>
                      )}
                      {mod.meeting_url && (
                        <a
                          href={mod.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100"
                        >
                          Unirse a la clase
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {mod.recording_status === 'published' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 font-medium">
                          <Check className="w-3 h-3" />
                          Grabación publicada
                        </span>
                      )}
                      {canCreate && mod.reminder_48h_sent_at && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 font-medium">
                          <Mail className="w-3 h-3" />
                          Email enviado
                        </span>
                      )}
                    </div>
                    {moduleFeedback?.id === mod.id && (
                      <p
                        className={`text-xs mt-2 font-medium ${
                          moduleFeedback.isError
                            ? 'text-red-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {moduleFeedback.text}
                      </p>
                    )}
                  </div>

                  {canCreate && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!mod.meeting_url && mod.workspace_room_id && (
                        <button
                          type="button"
                          disabled={generatingMeetId === mod.id}
                          onClick={() => handleGenerateMeet(mod.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-medium cursor-pointer"
                        >
                          {generatingMeetId === mod.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Video className="w-3.5 h-3.5" />
                          )}
                          Generar Meet
                        </button>
                      )}

                      {mod.workspace_room_id &&
                        mod.class_date &&
                        mod.recording_status !== 'published' && (
                          <button
                            type="button"
                            disabled={collectingRecId === mod.id}
                            onClick={() => handleCollectRecording(mod.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-medium cursor-pointer"
                          >
                            {collectingRecId === mod.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Video className="w-3.5 h-3.5" />
                            )}
                            Buscar grabación
                          </button>
                        )}

                      {mod.meeting_url && (
                        <button
                          type="button"
                          disabled={sendingEmailId === mod.id}
                          onClick={() => handleSendClassEmail(mod.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-medium cursor-pointer"
                        >
                          {sendingEmailId === mod.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                          {mod.reminder_48h_sent_at
                            ? 'Reenviar email'
                            : 'Enviar email'}
                        </button>
                      )}

                      {mod.meeting_url && (
                        <button
                          type="button"
                          onClick={() => handleCopyWhatsapp(mod)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium cursor-pointer"
                        >
                          {copiedWhatsappId === mod.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedWhatsappId === mod.id
                            ? '¡Copiado!'
                            : 'Copiar WhatsApp'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleNotifyClassDate(mod)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium cursor-pointer"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        {notifiedId === mod.id
                          ? '¡Aviso enviado!'
                          : 'Avisar fecha'}
                      </button>

                      {(isCoord || mod.created_by === profile.id) && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              editingModId === mod.id
                                ? setEditingModId(null)
                                : startEditModule(mod)
                            }
                            title="Editar clase"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteModule(mod.id)}
                            title="Eliminar módulo"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {canCreate && editingModId === mod.id && (
                  <form
                    onSubmit={(e) => handleUpdateModule(e, mod.id)}
                    className="p-5 bg-blue-50/40 border-b border-blue-100 space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Título de la clase / módulo
                        </label>
                        <input
                          type="text"
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Fecha y hora
                        </label>
                        <input
                          type="datetime-local"
                          min="2024-01-01T00:00"
                          max="2099-12-31T23:59"
                          value={editClassDate}
                          onChange={(e) => setEditClassDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    {isCoord && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Profesor asignado
                          </label>
                          <select
                            value={editTeacherId}
                            onChange={(e) => setEditTeacherId(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="">Todo el curso (general)</option>
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.full_name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Sala Workspace
                          </label>
                          <select
                            value={editRoomId}
                            onChange={(e) => setEditRoomId(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                          >
                            <option value="">Sin sala asignada</option>
                            {rooms.map((room) => (
                              <option key={room.id} value={room.id}>
                                {room.name} ({room.workspace_email})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Enlace de la clase (Meet / Zoom)
                        </label>
                        <input
                          type="url"
                          value={editMeetingUrl}
                          onChange={(e) => setEditMeetingUrl(e.target.value)}
                          placeholder="https://meet.google.com/..."
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Descripción
                        </label>
                        <input
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    {editError && (
                      <p className="text-xs text-red-600 font-medium">
                        {editError}
                      </p>
                    )}

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingModId(null)}
                        className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={editSaving}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                      >
                        {editSaving && (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        )}
                        Guardar cambios
                      </button>
                    </div>
                  </form>
                )}

                <div className="p-5 bg-slate-50/50">
                  {modResources.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Sin recursos asignados a este módulo todavía.{' '}
                      <Link
                        href="/campus/recursos"
                        className="text-blue-600 hover:underline font-medium"
                      >
                        Ver repositorio completo
                      </Link>
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {modResources.map((res) => (
                        <Link
                          key={res.id}
                          href="/campus/recursos"
                          className="flex items-center gap-3 p-3 rounded-xl bg-white border border-slate-200 hover:border-blue-300 transition-colors"
                        >
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            {res.resource_type === 'link' ? (
                              <Link2 className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {res.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {res.author_role === 'coordinacion'
                                ? 'Coordinación'
                                : res.profiles?.full_name ?? 'Profesor'}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
