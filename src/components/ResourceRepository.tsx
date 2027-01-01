'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { postBoardActivity } from '@/lib/announcements';
import type {
  Course,
  CourseModule,
  Profile,
  Resource,
  ResourceType,
} from '@/types/database';
import {
  BellRing,
  BookOpenText,
  Clock,
  Code2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pencil,
  Presentation,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

function toDatetimeLocal(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseUnlockAt(
  value: string
): { iso: string | null; isImmediate: boolean; error: string | null } {
  if (!value) return { iso: null, isImmediate: true, error: null };
  const parsed = new Date(value);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() < 2000 ||
    parsed.getFullYear() > 2100
  ) {
    return {
      iso: null,
      isImmediate: false,
      error:
        'La fecha de desbloqueo no es válida. Verificá que el año tenga 4 dígitos (ej: 2027).',
    };
  }
  return {
    iso: parsed.toISOString(),
    isImmediate: parsed <= new Date(),
    error: null,
  };
}

function getLinkMeta(url: string): {
  hostname: string;
  label: string;
  bg: string;
  iconBg: string;
  text: string;
} {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    hostname = '';
  }

  if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) {
    return {
      hostname,
      label: 'Video de YouTube',
      bg: 'from-rose-50 via-red-50 to-slate-50 border-rose-200',
      iconBg: 'bg-rose-600',
      text: 'text-rose-700',
    };
  }
  if (hostname.includes('drive.google.com') || hostname.includes('docs.google.com')) {
    return {
      hostname,
      label: 'Recurso en Google Drive',
      bg: 'from-amber-50 via-yellow-50 to-slate-50 border-amber-200',
      iconBg: 'bg-amber-600',
      text: 'text-amber-700',
    };
  }
  if (hostname.includes('meet.google.com')) {
    return {
      hostname,
      label: 'Sala de Google Meet',
      bg: 'from-emerald-50 via-teal-50 to-slate-50 border-emerald-200',
      iconBg: 'bg-emerald-600',
      text: 'text-emerald-700',
    };
  }
  return {
    hostname,
    label: 'Enlace externo',
    bg: 'from-blue-50 via-sky-50 to-slate-50 border-blue-200',
    iconBg: 'bg-blue-600',
    text: 'text-blue-700',
  };
}

function LinkThumbnail({ url, title }: { url: string; title: string }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);

  const meta = useMemo(() => getLinkMeta(url), [url]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setImageUrl(null);

    fetch(`/api/link-preview?url=${encodeURIComponent(url)}`)
      .then((r) => r.json())
      .then((data: { image?: string | null }) => {
        if (!cancelled) {
          if (data.image) setImageUrl(data.image);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  if (loading) {
    return (
      <div className="mt-3 h-40 rounded-xl border border-slate-200 bg-slate-100 animate-pulse" />
    );
  }

  if (imageUrl && !failed) {
    return (
      <div className="mt-3 space-y-2.5">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={`Vista previa de ${title}`}
            onError={() => setFailed(true)}
            className="w-full h-40 object-cover hover:scale-[1.01] transition-transform"
          />
        </a>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={`rounded-xl border bg-gradient-to-r ${meta.bg} px-4 py-3 flex items-center gap-3 hover:brightness-[0.98] transition`}
        >
          <div
            className={`w-10 h-10 rounded-lg ${meta.iconBg} text-white flex items-center justify-center shrink-0 shadow-xs`}
          >
            <Link2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span
              className={`text-[10px] font-bold uppercase tracking-wider ${meta.text} block`}
            >
              {meta.label}
            </span>
            <span className="text-xs font-medium text-slate-700 truncate block">
              {meta.hostname ? `${title} · ${meta.hostname}` : title}
            </span>
          </div>
        </a>
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`mt-3 h-40 rounded-xl border bg-gradient-to-br ${meta.bg} flex flex-col items-center justify-center gap-2 px-4 text-center hover:brightness-[0.98] transition`}
    >
      <div className="w-11 h-11 rounded-xl bg-white border border-blue-100 shadow-xs flex items-center justify-center overflow-hidden">
        {meta.hostname && !faviconFailed ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(meta.hostname)}&sz=64`}
            alt={meta.hostname}
            onError={() => setFaviconFailed(true)}
            className="w-6 h-6 object-contain"
          />
        ) : (
          <Globe className="w-5 h-5 text-blue-600" />
        )}
      </div>
      <div className="min-w-0 max-w-full">
        <span
          className={`text-[10px] font-bold uppercase tracking-wider ${meta.text} block truncate`}
        >
          {meta.hostname ? `${meta.label} · ${meta.hostname}` : meta.label}
        </span>
        <span className="text-xs font-medium text-slate-700 line-clamp-1 block mt-0.5">
          {title}
        </span>
      </div>
    </a>
  );
}

function ResourceVisualThumbnail({
  resource,
  onOpen,
}: {
  resource: Resource;
  onOpen?: () => void;
}) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const ext = (resource.file_name?.split('.').pop() ?? '').toLowerCase();
  const isImage = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext);

  useEffect(() => {
    if (resource.resource_type !== 'file' || !isImage || !resource.file_path) {
      return;
    }
    let cancelled = false;
    const supabase = createClient();
    supabase.storage
      .from('course-resources')
      .createSignedUrl(resource.file_path, 300)
      .then(({ data }) => {
        if (!cancelled && data?.signedUrl) {
          setImgUrl(data.signedUrl);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [resource.resource_type, resource.file_path, isImage]);

  if (resource.resource_type === 'file' && isImage && imgUrl) {
    return (
      <div className="mt-3 space-y-2.5">
        <button
          type="button"
          onClick={onOpen}
          className="block w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 cursor-pointer"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgUrl}
            alt={resource.title}
            className="w-full h-40 object-cover hover:scale-[1.01] transition-transform"
          />
        </button>
        <button
          type="button"
          onClick={onOpen}
          className="w-full text-left rounded-xl border border-violet-200 bg-gradient-to-r from-violet-50 via-purple-50 to-slate-50 px-4 py-3 flex items-center gap-3 hover:brightness-[0.98] transition cursor-pointer"
        >
          <div className="w-10 h-10 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-violet-700 block">
              Imagen adjunta
            </span>
            <span className="text-xs font-medium text-slate-700 truncate block">
              {resource.file_name ?? resource.title}
            </span>
          </div>
        </button>
      </div>
    );
  }

  if (resource.resource_type === 'text') {
    return (
      <div className="mt-3 rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50 via-blue-50 to-slate-50 px-4 py-3 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
          <BookOpenText className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">
            Guía / Instructivo en texto
          </span>
          <span className="text-xs font-medium text-slate-700 truncate block">
            {resource.title}
          </span>
        </div>
      </div>
    );
  }

  if (resource.resource_type !== 'file') return null;

  const badgeMap: Record<
    string,
    { label: string; bg: string; iconBg: string; text: string; Icon: typeof FileText }
  > = {
    pdf: {
      label: 'Documento PDF',
      bg: 'from-rose-50 via-red-50 to-slate-50 border-rose-200',
      iconBg: 'bg-rose-600',
      text: 'text-rose-700',
      Icon: FileText,
    },
    ppt: {
      label: 'Presentación',
      bg: 'from-orange-50 via-amber-50 to-slate-50 border-orange-200',
      iconBg: 'bg-orange-600',
      text: 'text-orange-700',
      Icon: Presentation,
    },
    pptx: {
      label: 'Presentación PPTX',
      bg: 'from-orange-50 via-amber-50 to-slate-50 border-orange-200',
      iconBg: 'bg-orange-600',
      text: 'text-orange-700',
      Icon: Presentation,
    },
    doc: {
      label: 'Documento Word',
      bg: 'from-blue-50 via-sky-50 to-slate-50 border-blue-200',
      iconBg: 'bg-blue-600',
      text: 'text-blue-700',
      Icon: FileText,
    },
    docx: {
      label: 'Documento DOCX',
      bg: 'from-blue-50 via-sky-50 to-slate-50 border-blue-200',
      iconBg: 'bg-blue-600',
      text: 'text-blue-700',
      Icon: FileText,
    },
    html: {
      label: 'Recurso Web HTML',
      bg: 'from-emerald-50 via-teal-50 to-slate-50 border-emerald-200',
      iconBg: 'bg-emerald-600',
      text: 'text-emerald-700',
      Icon: Code2,
    },
    htm: {
      label: 'Recurso Web HTML',
      bg: 'from-emerald-50 via-teal-50 to-slate-50 border-emerald-200',
      iconBg: 'bg-emerald-600',
      text: 'text-emerald-700',
      Icon: Code2,
    },
    xls: {
      label: 'Planilla Excel',
      bg: 'from-green-50 via-emerald-50 to-slate-50 border-green-200',
      iconBg: 'bg-green-600',
      text: 'text-green-700',
      Icon: FileSpreadsheet,
    },
    xlsx: {
      label: 'Planilla XLSX',
      bg: 'from-green-50 via-emerald-50 to-slate-50 border-green-200',
      iconBg: 'bg-green-600',
      text: 'text-green-700',
      Icon: FileSpreadsheet,
    },
    zip: {
      label: 'Archivo Comprimido',
      bg: 'from-slate-100 via-slate-50 to-white border-slate-200',
      iconBg: 'bg-slate-700',
      text: 'text-slate-700',
      Icon: FileArchive,
    },
  };

  const style = badgeMap[ext] ?? {
    label: ext ? `Archivo .${ext.toUpperCase()}` : 'Archivo adjunto',
    bg: 'from-slate-100 via-slate-50 to-white border-slate-200',
    iconBg: isImage ? 'bg-violet-600' : 'bg-indigo-600',
    text: 'text-slate-700',
    Icon: isImage ? ImageIcon : FileText,
  };
  const TypeIcon = style.Icon;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full text-left mt-3 rounded-xl border bg-gradient-to-r ${style.bg} px-4 py-3 flex items-center gap-3 hover:brightness-[0.98] transition cursor-pointer`}
    >
      <div
        className={`w-10 h-10 rounded-lg ${style.iconBg} text-white flex items-center justify-center shrink-0 shadow-xs`}
      >
        <TypeIcon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <span
          className={`text-[10px] font-bold uppercase tracking-wider ${style.text} block`}
        >
          {style.label}
        </span>
        <span className="text-xs font-medium text-slate-700 truncate block">
          {resource.file_name ?? resource.title}
        </span>
      </div>
    </button>
  );
}

export function ResourceRepository({
  profile,
  course,
  cohortId = null,
  modules,
  initialResources,
}: {
  profile: Profile;
  course: Course | null;
  cohortId?: string | null;
  modules: CourseModule[];
  initialResources: Resource[];
}) {
  const canUpload =
    profile.role === 'coordinacion' || profile.role === 'profesor';

  const [resources, setResources] = useState<Resource[]>(initialResources);
  const [search, setSearch] = useState('');
  const [filterModule, setFilterModule] = useState('all');
  const [filterAuthorRole, setFilterAuthorRole] = useState('all');
  const [filterType, setFilterType] = useState<'all' | ResourceType>('all');

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [resourceType, setResourceType] = useState<ResourceType>('file');
  const [moduleId, setModuleId] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [contentText, setContentText] = useState('');
  const [unlockAt, setUnlockAt] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [visibleToStudents, setVisibleToStudents] = useState(false);
  const [notifyStudents, setNotifyStudents] = useState(true);
  const [togglingVisibilityId, setTogglingVisibilityId] = useState<
    string | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editModuleId, setEditModuleId] = useState('');
  const [editUnlockAt, setEditUnlockAt] = useState('');
  const [editExternalUrl, setEditExternalUrl] = useState('');
  const [editContentText, setEditContentText] = useState('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function addFiles(incoming: File[]) {
    setFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}:${f.size}`));
      const uniqueNew = incoming.filter(
        (f) => !existingKeys.has(`${f.name}:${f.size}`)
      );
      return [...prev, ...uniqueNew];
    });
    if (!title.trim() && incoming.length === 1) {
      setTitle(incoming[0].name.replace(/\.[^.]+$/, ''));
    }
    if (error) setError(null);
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  }

  const filtered = useMemo(() => {
    const normalize = (str: string) =>
      str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const q = normalize(search.trim());

    return resources.filter((r) => {
      const matchesSearch =
        !q ||
        normalize(r.title).includes(q) ||
        normalize(r.description ?? '').includes(q) ||
        normalize(r.file_name ?? '').includes(q) ||
        normalize(r.content_text ?? '').includes(q) ||
        normalize(r.external_url ?? '').includes(q) ||
        normalize(r.profiles?.full_name ?? '').includes(q);
      const matchesModule =
        filterModule === 'all' ||
        (filterModule === 'none' ? !r.module_id : r.module_id === filterModule);
      const matchesRole =
        filterAuthorRole === 'all' || r.author_role === filterAuthorRole;
      const matchesType =
        filterType === 'all' || r.resource_type === filterType;
      return matchesSearch && matchesModule && matchesRole && matchesType;
    });
  }, [resources, search, filterModule, filterAuthorRole, filterType]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!course) return;
    setError(null);
    setSaving(true);

    try {
      const supabase = createClient();
      const authorRole =
        profile.role === 'coordinacion' ? 'coordinacion' : 'profesor';

      const { iso: unlockAtIso, isImmediate, error: dateError } =
        parseUnlockAt(unlockAt);
      if (dateError) {
        setError(dateError);
        setSaving(false);
        return;
      }

      if (resourceType === 'file') {
        if (files.length === 0) {
          setError('Arrastrá o seleccioná al menos un archivo para subir.');
          setSaving(false);
          return;
        }

        const createdResources: Resource[] = [];

        for (const currentFile of files) {
          const safeName = currentFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          const path = `${profile.id}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;
          const { error: uploadErr } = await supabase.storage
            .from('course-resources')
            .upload(path, currentFile);

          if (uploadErr) {
            setError(
              `Error al subir "${currentFile.name}": ${uploadErr.message}`
            );
            setSaving(false);
            return;
          }

          const itemTitle =
            files.length === 1
              ? title.trim()
              : `${title.trim()} (${currentFile.name})`;

          const selectedModule = modules.find((m) => m.id === moduleId);
          const scopedTeacherId =
            selectedModule?.teacher_id ??
            (profile.role === 'profesor' ? profile.id : null);

          const { data, error: insertErr } = await supabase
            .from('resources')
            .insert({
              course_id: course.id,
              cohort_id: cohortId,
              module_id: moduleId || null,
              teacher_id: scopedTeacherId,
              title: itemTitle,
              description: description.trim() || null,
              resource_type: 'file',
              file_path: path,
              file_name: currentFile.name,
              external_url: null,
              content_text: null,
              author_id: profile.id,
              author_role: authorRole,
              unlock_at: unlockAtIso,
              is_visible_to_students: visibleToStudents,
            })
            .select('*, profiles:author_id(id, full_name, role)')
            .single<Resource>();

          if (insertErr) {
            setError(insertErr.message);
            setSaving(false);
            return;
          }

          createdResources.push(data);
        }

        if (
          visibleToStudents &&
          notifyStudents &&
          isImmediate &&
          createdResources.length > 0
        ) {
          const summaryTitle =
            createdResources.length === 1
              ? createdResources[0].title
              : `${title.trim()} (${createdResources.length} archivos)`;
          await supabase.rpc('notify_course_students', {
            p_course_id: course.id,
            p_type: 'resource',
            p_title: `Nuevo recurso disponible: ${summaryTitle}`,
            p_message: `${authorRole === 'coordinacion' ? 'Coordinación' : profile.full_name} agregó nuevos materiales de estudio a Recursos.`,
            p_link_url: '/campus/recursos',
          });
        }

        if (visibleToStudents && createdResources.length > 0) {
          const summaryTitle =
            createdResources.length === 1
              ? createdResources[0].title
              : `${title.trim()} (${createdResources.length} archivos)`;
          await postBoardActivity(supabase, {
            courseId: course.id,
            cohortId,
            authorId: profile.id,
            title: `Nuevo recurso publicado: ${summaryTitle}`,
            body: isImmediate
              ? `Se publicó "${summaryTitle}" en la sección Recursos.`
              : `Se cargó "${summaryTitle}" en Recursos (disponible desde el ${new Date(unlockAtIso!).toLocaleDateString('es-AR')}).`,
            category: 'recurso',
          });
        }

        setResources((prev) => [...createdResources, ...prev]);
      } else {
        const selectedModule = modules.find((m) => m.id === moduleId);
        const scopedTeacherId =
          selectedModule?.teacher_id ??
          (profile.role === 'profesor' ? profile.id : null);

        const { data, error: insertErr } = await supabase
          .from('resources')
          .insert({
            course_id: course.id,
            cohort_id: cohortId,
            module_id: moduleId || null,
            teacher_id: scopedTeacherId,
            title: title.trim(),
            description: description.trim() || null,
            resource_type: resourceType,
            file_path: null,
            file_name: null,
            external_url: resourceType === 'link' ? externalUrl.trim() : null,
            content_text: resourceType === 'text' ? contentText.trim() : null,
            author_id: profile.id,
            author_role: authorRole,
            unlock_at: unlockAtIso,
            is_visible_to_students: visibleToStudents,
          })
          .select('*, profiles:author_id(id, full_name, role)')
          .single<Resource>();

        if (insertErr) {
          setError(insertErr.message);
          setSaving(false);
          return;
        }

        if (visibleToStudents && notifyStudents && isImmediate) {
          await supabase.rpc('notify_course_students', {
            p_course_id: course.id,
            p_type: 'resource',
            p_title: `Nuevo recurso disponible: ${data.title}`,
            p_message: `${authorRole === 'coordinacion' ? 'Coordinación' : profile.full_name} agregó un nuevo material de estudio a Recursos.`,
            p_link_url: '/campus/recursos',
          });
        }

        if (visibleToStudents) {
          await postBoardActivity(supabase, {
            courseId: course.id,
            cohortId,
            authorId: profile.id,
            title: `Nuevo recurso publicado: ${data.title}`,
            body: isImmediate
              ? `Se publicó "${data.title}" en la sección Recursos.`
              : `Se cargó "${data.title}" en Recursos (disponible desde el ${new Date(unlockAtIso!).toLocaleDateString('es-AR')}).`,
            category: 'recurso',
          });
        }

        setResources((prev) => [data, ...prev]);
      }

      setTitle('');
      setDescription('');
      setExternalUrl('');
      setContentText('');
      setUnlockAt('');
      setFiles([]);
      setVisibleToStudents(false);
      setShowForm(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? `No se pudo guardar el recurso: ${err.message}`
          : 'No se pudo guardar el recurso.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload(res: Resource) {
    if (!res.file_path) return;
    const supabase = createClient();
    const { data, error: urlErr } = await supabase.storage
      .from('course-resources')
      .createSignedUrl(res.file_path, 300);

    if (!urlErr && data?.signedUrl) {
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    }
  }

  function startEdit(res: Resource) {
    setEditingId(res.id);
    setEditTitle(res.title);
    setEditDescription(res.description ?? '');
    setEditModuleId(res.module_id ?? '');
    setEditUnlockAt(toDatetimeLocal(res.unlock_at));
    setEditExternalUrl(res.external_url ?? '');
    setEditContentText(res.content_text ?? '');
    setEditFile(null);
    setEditError(null);
  }

  async function handleUpdate(e: React.FormEvent, res: Resource) {
    e.preventDefault();
    setEditError(null);
    const { iso: unlockAtIso, error: dateError } = parseUnlockAt(editUnlockAt);
    if (dateError) {
      setEditError(dateError);
      return;
    }

    setSavingEdit(true);
    try {
      const supabase = createClient();
      let nextFilePath = res.file_path;
      let nextFileName = res.file_name;

      if (res.resource_type === 'file' && editFile) {
        const safeName = editFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const newPath = `${profile.id}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('course-resources')
          .upload(newPath, editFile);

        if (uploadErr) {
          setEditError(`Error al subir archivo: ${uploadErr.message}`);
          setSavingEdit(false);
          return;
        }

        if (res.file_path) {
          await supabase.storage
            .from('course-resources')
            .remove([res.file_path]);
        }
        nextFilePath = newPath;
        nextFileName = editFile.name;
      }

      const { data, error: updateErr } = await supabase
        .from('resources')
        .update({
          title: editTitle.trim(),
          description: editDescription.trim() || null,
          module_id: editModuleId || null,
          unlock_at: unlockAtIso,
          file_path: nextFilePath,
          file_name: nextFileName,
          external_url:
            res.resource_type === 'link' ? editExternalUrl.trim() : null,
          content_text:
            res.resource_type === 'text' ? editContentText.trim() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', res.id)
        .select('*, profiles:author_id(id, full_name, role)')
        .single<Resource>();

      if (updateErr) {
        setEditError(updateErr.message);
        setSavingEdit(false);
        return;
      }

      setResources((prev) => prev.map((r) => (r.id === res.id ? data : r)));
      if (course) {
        await postBoardActivity(supabase, {
          courseId: course.id,
          cohortId,
          authorId: profile.id,
          title: `Recurso actualizado: ${data.title}`,
          body: `Se actualizaron los datos de "${data.title}" en la sección Recursos.`,
          category: 'recurso',
        });
      }
      setEditingId(null);
    } catch (err) {
      setEditError(
        err instanceof Error
          ? `No se pudo actualizar: ${err.message}`
          : 'No se pudo actualizar el recurso.'
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleVisibility(res: Resource) {
    setTogglingVisibilityId(res.id);
    const nextVisible = !Boolean(res.is_visible_to_students);
    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc(
      'toggle_resource_student_visibility',
      {
        p_resource_id: res.id,
        p_visible: nextVisible,
      }
    );

    if (!rpcErr) {
      setResources((prev) =>
        prev.map((r) =>
          r.id === res.id
            ? {
                ...r,
                is_visible_to_students: nextVisible,
                unlock_at: nextVisible ? null : r.unlock_at,
              }
            : r
        )
      );
      if (nextVisible && course) {
        await postBoardActivity(supabase, {
          courseId: course.id,
          cohortId,
          authorId: profile.id,
          title: `Recurso habilitado para alumnos: ${res.title}`,
          body: `Ya está disponible "${res.title}" en la sección Recursos.`,
          category: 'recurso',
        });
      }
    }
    setTogglingVisibilityId(null);
  }

  async function handleDelete(res: Resource) {
    const supabase = createClient();
    if (res.file_path) {
      await supabase.storage.from('course-resources').remove([res.file_path]);
    }
    const { error: delErr } = await supabase
      .from('resources')
      .delete()
      .eq('id', res.id);
    if (!delErr) {
      setResources((prev) => prev.filter((r) => r.id !== res.id));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Repositorio de Recursos
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Materiales cargados por Coordinación y Profesores para preparar
            clases y exámenes.
          </p>
        </div>

        {canUpload && (
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer self-start"
          >
            <FolderPlus className="w-4 h-4" />
            Cargar recurso
          </button>
        )}
      </div>

      {/* Upload Form */}
      {canUpload && showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-slate-900">
            Agregar material al Repositorio
          </h2>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Título del recurso
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Guía práctica de Prompt Engineering"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipo de recurso
              </label>
              <select
                value={resourceType}
                onChange={(e) =>
                  setResourceType(e.target.value as ResourceType)
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="file">Archivo (PDF, PPT, ZIP...)</option>
                <option value="link">Enlace externo (Colab, Drive, Video)</option>
                <option value="text">Nota / Guía en texto</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Módulo / Clase (opcional)
              </label>
              <select
                value={moduleId}
                onChange={(e) => setModuleId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">General del curso</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Fecha de desbloqueo (opcional — vacío = inmediato)
              </label>
              <input
                type="datetime-local"
                min="2024-01-01T00:00"
                max="2099-12-31T23:59"
                value={unlockAt}
                onChange={(e) => setUnlockAt(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Descripción breve
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Para qué clase o examen sirve este recurso..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          {resourceType === 'file' && (
            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-slate-700">
                Archivo(s)
              </label>
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                  const dropped = Array.from(e.dataTransfer.files);
                  if (dropped.length > 0) addFiles(dropped);
                }}
                className={`flex flex-col items-center justify-center gap-1.5 border-2 border-dashed rounded-xl p-5 text-sm transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50/70 text-blue-700'
                    : 'border-slate-300 text-slate-600 hover:border-blue-400'
                }`}
              >
                <Upload className="w-5 h-5 text-blue-600" />
                <span className="font-medium">
                  Arrastrá uno o varios archivos aquí, o hacé clic para
                  seleccionarlos
                </span>
                <span className="text-xs text-slate-400">
                  Luego podés completar el título, módulo y descripción antes de
                  publicar.
                </span>
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    if (picked.length > 0) addFiles(picked);
                    e.target.value = '';
                  }}
                />
              </label>

              {files.length > 0 && (
                <div className="space-y-1.5">
                  {files.map((f, idx) => (
                    <div
                      key={`${f.name}-${f.size}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="truncate font-medium text-slate-800">
                          {f.name}
                        </span>
                        <span className="text-slate-400 shrink-0">
                          ({Math.max(1, Math.round(f.size / 1024))} KB)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        title="Quitar archivo"
                        className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {resourceType === 'link' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                URL del recurso
              </label>
              <input
                type="url"
                required
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://colab.research.google.com/..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          )}

          {resourceType === 'text' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contenido de la guía
              </label>
              <textarea
                required
                rows={4}
                value={contentText}
                onChange={(e) => setContentText(e.target.value)}
                placeholder="Escribí la guía o consigna..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-col gap-1.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={visibleToStudents}
                  onChange={(e) => setVisibleToStudents(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <Eye className="w-3.5 h-3.5 text-blue-600" />
                Habilitar para alumnos al publicar (si no, solo visible para
                Profesores y Coordinación)
              </label>

              {visibleToStudents && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyStudents}
                    onChange={(e) => setNotifyStudents(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <BellRing className="w-3.5 h-3.5 text-amber-600" />
                  Notificar a los alumnos (si se publica de inmediato)
                </label>
              )}
            </div>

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
                Publicar recurso
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título, descripción, archivo, texto o autor..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-8 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                title="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <select
            value={filterType}
            onChange={(e) =>
              setFilterType(e.target.value as 'all' | ResourceType)
            }
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
          >
            <option value="all">Todos los tipos</option>
            <option value="file">Archivos</option>
            <option value="link">Enlaces</option>
            <option value="text">Guías en texto</option>
          </select>
          <select
            value={filterModule}
            onChange={(e) => setFilterModule(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
          >
            <option value="all">Todos los módulos</option>
            <option value="none">General del curso</option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <select
            value={filterAuthorRole}
            onChange={(e) => setFilterAuthorRole(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
          >
            <option value="all">Todos los autores</option>
            <option value="coordinacion">Coordinación</option>
            <option value="profesor">Profesores</option>
          </select>
        </div>

        {(search.trim() ||
          filterType !== 'all' ||
          filterModule !== 'all' ||
          filterAuthorRole !== 'all') && (
          <div className="flex items-center justify-between text-xs text-slate-500 px-1">
            <span>
              Mostrando <strong>{filtered.length}</strong> de{' '}
              <strong>{resources.length}</strong> recursos
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setFilterType('all');
                setFilterModule('all');
                setFilterAuthorRole('all');
              }}
              className="text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {/* Resource List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          No se encontraron recursos con los filtros seleccionados.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((res) => {
            const canManage =
              profile.role === 'coordinacion' ||
              (profile.role === 'profesor' &&
                res.author_role === 'profesor' &&
                res.author_id === profile.id);
            const isFuture =
              res.unlock_at && new Date(res.unlock_at) > new Date();

            return (
              <div
                key={res.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                          res.author_role === 'coordinacion'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        {res.author_role === 'coordinacion'
                          ? 'Coordinación'
                          : `Prof. ${res.profiles?.full_name ?? ''}`}
                      </span>
                      {canUpload && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                            res.is_visible_to_students
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {res.is_visible_to_students ? (
                            <>
                              <Eye className="w-3 h-3" />
                              Visible para alumnos
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" />
                              Solo profesores
                            </>
                          )}
                        </span>
                      )}
                      {isFuture && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          <Clock className="w-3 h-3" />
                          Programado:{' '}
                          {new Date(res.unlock_at!).toLocaleDateString('es-AR')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {canUpload && (
                        <button
                          type="button"
                          disabled={togglingVisibilityId === res.id}
                          onClick={() => handleToggleVisibility(res)}
                          title={
                            res.is_visible_to_students
                              ? 'Ocultar a alumnos'
                              : 'Activar para alumnos'
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            res.is_visible_to_students
                              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-blue-600 text-white hover:bg-blue-700'
                          }`}
                        >
                          {res.is_visible_to_students ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              Ocultar
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" />
                              Activar para alumnos
                            </>
                          )}
                        </button>
                      )}
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              editingId === res.id
                                ? setEditingId(null)
                                : startEdit(res)
                            }
                            title="Editar recurso"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(res)}
                            title="Eliminar recurso"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {editingId === res.id ? (
                    <form
                      onSubmit={(e) => handleUpdate(e, res)}
                      className="mt-3 space-y-3 border-t border-slate-100 pt-3"
                    >
                      {editError && (
                        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                          {editError}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Título
                        </label>
                        <input
                          type="text"
                          required
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Módulo / Clase
                          </label>
                          <select
                            value={editModuleId}
                            onChange={(e) => setEditModuleId(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs bg-white"
                          >
                            <option value="">General del curso</option>
                            {modules.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Fecha de desbloqueo
                          </label>
                          <input
                            type="datetime-local"
                            min="2024-01-01T00:00"
                            max="2099-12-31T23:59"
                            value={editUnlockAt}
                            onChange={(e) => setEditUnlockAt(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Descripción breve
                        </label>
                        <input
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                        />
                      </div>

                      {res.resource_type === 'file' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Reemplazar archivo (opcional)
                          </label>
                          <input
                            type="file"
                            onChange={(e) =>
                              setEditFile(e.target.files?.[0] ?? null)
                            }
                            className="w-full text-xs text-slate-600"
                          />
                        </div>
                      )}

                      {res.resource_type === 'link' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            URL del recurso
                          </label>
                          <input
                            type="url"
                            required
                            value={editExternalUrl}
                            onChange={(e) => setEditExternalUrl(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      )}

                      {res.resource_type === 'text' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Contenido de la guía
                          </label>
                          <textarea
                            required
                            rows={3}
                            value={editContentText}
                            onChange={(e) => setEditContentText(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                          />
                        </div>
                      )}

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={savingEdit}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {savingEdit && (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          )}
                          Guardar cambios
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <h3 className="font-bold text-slate-900 text-base mt-2.5 flex items-center gap-2">
                        {res.resource_type === 'link' ? (
                          <Link2 className="w-4 h-4 text-blue-600 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                        )}
                        {res.title}
                      </h3>

                      {res.description && (
                        <p className="text-sm text-slate-600 mt-1">
                          {res.description}
                        </p>
                      )}

                      {res.resource_type === 'link' && res.external_url ? (
                        <LinkThumbnail
                          url={res.external_url}
                          title={res.title}
                        />
                      ) : (
                        <ResourceVisualThumbnail
                          resource={res}
                          onOpen={() => handleDownload(res)}
                        />
                      )}

                      {res.resource_type === 'text' && res.content_text && (
                        <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 whitespace-pre-line">
                          {res.content_text}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                  <span className="text-slate-400">
                    {new Date(res.created_at).toLocaleDateString('es-AR')}
                  </span>

                  {res.resource_type === 'file' && res.file_path && (
                    <button
                      type="button"
                      onClick={() => handleDownload(res)}
                      className="inline-flex items-center gap-1.5 font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      Descargar {res.file_name ? `(${res.file_name})` : ''}
                    </button>
                  )}

                  {res.resource_type === 'link' && res.external_url && (
                    <a
                      href={res.external_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-blue-600 hover:text-blue-700"
                    >
                      Abrir enlace
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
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
