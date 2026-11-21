import { useEffect, useState, type ReactNode } from "react"
import { Link, Navigate, Route, Routes, useNavigate, useParams } from "react-router"
import { AnimatePresence, motion } from "framer-motion"
import {
  IconAlertTriangle, IconArrowDown, IconArrowRight, IconArrowUp, IconBolt, IconCalendarPlus, IconChalkboard, IconCheck, IconChevronDown,
  IconClipboardCheck, IconClockHour4, IconCreditCard, IconDeviceFloppy, IconDownload, IconExternalLink, IconHourglass, IconLock, IconMessages,
  IconMovie, IconNotes, IconPencil, IconPhoto, IconPackage, IconPlus, IconPresentation, IconQuestionMark, IconSchool, IconTicket, IconTrash, IconUserPlus, IconUsersGroup, IconVideo, IconX,
} from "@tabler/icons-react"
import { api, download, fileUrl, setToken, type SessionUser } from "../shared/src/api"
import { Sprout } from "../shared/src/art"
import { ChoiceChips, DateTimeField, FileDrop, FormSection, Fields, PermissionPicker, Segmented, Select, TextArea, TextField } from "../shared/src/form"
import { useI18n } from "../shared/src/i18n"
import { Meeting } from "../shared/src/meeting"
import { teacherPermissions } from "../shared/src/permissions"
import { PaymentsPaused, usePaymentsOnline } from "../shared/src/plans"
import { Resource } from "../shared/src/resource"
import { Boot, LoginCard, Shell, type NavItem } from "../shared/src/shell"
import {
  ActionMenu, Alert, Avatar, Badge, Button, ButtonLink, Card, CardHead, CardSkeleton, ConfirmDialog, CoverImage, CoverTiles, Dialog, EmptyState, ErrorState,
  IconButton, Meter, PageHeader, Skeleton, StatCard, StatusBadge, celebrate, enumText, formatDate, useAction, useToast,
} from "../shared/src/ui"

const nav: (NavItem & { permission?: string })[] = [
  { to: "/", ar: "الرئيسية", en: "Home", group: "الاستوديو|Studio" },
  { to: "/courses", ar: "الدورات", en: "Courses", permission: "can-view-courses" },
  { to: "/summaries", ar: "الملخصات", en: "Summaries", permission: "can-view-summaries" },
  { to: "/exams", ar: "الاختبارات", en: "Exams", permission: "can-view-exams" },
  { to: "/groups", ar: "المجموعات", en: "Groups", permission: "can-view-groups", group: "الناس|People" },
  { to: "/students", ar: "الطلاب", en: "Students", permission: "can-view-students" },
  { to: "/assistants", ar: "المساعدون", en: "Assistants", permission: "can-view-employees" },
  { to: "/classrooms", ar: "القاعات", en: "Classrooms", permission: "can-view-classrooms", group: "الحصص|Live" },
  { to: "/sessions", ar: "الجلسات", en: "Sessions", permission: "can-view-sessions" },
  { to: "/chat", ar: "المحادثة", en: "Chat", permission: "can-view-meetings" },
  { to: "/plans", ar: "الباقات", en: "Plans", permission: "can-view-plans", group: "الحساب|Account" },
  { to: "/profile", ar: "الملف", en: "Profile" },
]

type Row = Record<string, string>
const list = <T,>(data: T[] | { items?: T[] }) => (Array.isArray(data) ? data : data.items ?? [])

export default function App() {
  return <Routes><Route path="/login" element={<Login />} /><Route path="/*" element={<Frame />} /></Routes>
}

function Login() {
  const navigate = useNavigate()
  const { tr } = useI18n()
  return <LoginCard title={tr("لوحة المعلم والمساعد", "Teacher and assistant")} onSubmit={async (phone, password) => {
    const result = await api<{ token: string }>("/api/auth/teacher/login", { method: "POST", body: JSON.stringify({ phone, password }) })
    setToken(result.token)
    navigate("/")
  }} />
}

function Screen({ lede, actions, children, title }: { lede?: ReactNode; actions?: ReactNode; children: ReactNode; title?: string }) {
  return <div className="page"><PageHeader title={title} lede={lede} actions={actions} />{children}</div>
}

function Frame() {
  const [me, setMe] = useState<SessionUser | null>(null)
  const navigate = useNavigate()
  const { tr } = useI18n()
  useEffect(() => { api<SessionUser>("/api/auth/me").then(setMe).catch(() => navigate("/login")) }, [navigate])
  if (!me) return <Boot />
  const items = nav.filter((item) => !item.permission || me.permissions.includes(item.permission))
  return (
    <Shell title={tr("المعلم", "Teacher")} items={items} user={me}>
      <Routes>
        <Route path="/" element={<Home me={me} items={items} />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/:id" element={<CourseDesk />} />
        <Route path="/summaries" element={<Summaries />} />
        <Route path="/exams" element={<Exams />} />
        <Route path="/exams/:id" element={<ExamDesk />} />
        <Route path="/groups" element={<Groups />} />
        <Route path="/students" element={<Screen lede={tr("الطلاب المرتبطون بدوراتك.", "Students linked to your courses.")}>
          <Resource path="/api/teacher/students" title={tr("الطلاب", "Students")} columns={[
            { key: "firstName", label: tr("الاسم", "Name"), render: (row) => <span className="cell-main"><Avatar name={String(row.firstName ?? "?")} />{String(row.firstName ?? "—")}</span> },
            { key: "phone", label: tr("الهاتف", "Phone"), render: (row) => <span dir="ltr" className="num">{String(row.phone ?? "—")}</span> },
          ]} />
        </Screen>} />
        <Route path="/assistants" element={<Staff />} />
        <Route path="/classrooms" element={<Classrooms />} />
        <Route path="/sessions" element={<Sessions />} />
        <Route path="/meetings/:id" element={<MeetingRoom />} />
        <Route path="/plans" element={<Plans me={me} />} />
        <Route path="/chat" element={<Chat />} />
        <Route path="/profile" element={<Profile me={me} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  )
}

/* ---------------- Home ---------------- */

function Home({ me, items }: { me: SessionUser; items: NavItem[] }) {
  const { tr, locale } = useI18n()
  const [data, setData] = useState<{ codeBalance: number; monthlyStudents: number; hourHours: number; subscriptionEndsAt?: string | null } | null>(null)
  const [courses, setCourses] = useState<Row[]>([])
  const [error, setError] = useState("")
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setError("")
    api<NonNullable<typeof data>>("/api/teacher/home").then(setData).catch((reason) => setError(reason.message))
    api<{ items: Row[] }>("/api/teacher/courses").then((page) => setCourses(page.items ?? [])).catch(() => setCourses([]))
  }, [attempt])
  const can = (to: string) => items.some((item) => item.to === to)
  const hour = new Date().getHours()
  const greeting = hour < 12 ? tr("صباح الخير", "Good morning") : hour < 18 ? tr("نهارك سعيد", "Good afternoon") : tr("مساء الخير", "Good evening")
  const ends = data?.subscriptionEndsAt ? new Date(data.subscriptionEndsAt) : null
  const daysLeft = ends ? Math.ceil((ends.getTime() - Date.now()) / 86400000) : null
  return (
    <div className="page">
      <section className="hero" style={{ marginTop: 16 }}>
        <div>
          <p className="hero-date">{new Date().toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1>{greeting}{tr("، ", ", ")}{me.name}</h1>
          <p>{tr("هذا استوديوك. ابنِ دوراتك، ووزّع أكوادك، وابدأ حصصك المباشرة من هنا.", "This is your studio. Build courses, hand out codes, and start live classes from here.")}</p>
          <div className="hero-actions">
            {can("/courses") ? <ButtonLink to="/courses" variant="secondary" className="on-hero" icon={IconPresentation}>{tr("دوراتي", "My courses")}</ButtonLink> : null}
            {can("/sessions") ? <ButtonLink to="/sessions" className="on-hero-ghost" icon={IconCalendarPlus}>{tr("جدولة حصة", "Schedule a class")}</ButtonLink> : null}
          </div>
        </div>
        <Sprout className="hero-art" mood="wave" />
      </section>

      {error ? <Card><ErrorState message={error} onRetry={() => setAttempt((n) => n + 1)} /></Card> : !data ? <CardSkeleton count={4} /> : (
        <div className="stats">
          <StatCard hero label={tr("رصيد الأكواد", "Code balance")} value={data.codeBalance} icon={IconTicket} tone="green" hint={tr("أكواد يمكنك توليدها", "Codes you can still generate")} />
          <StatCard label={tr("طلاب هذا الشهر", "Students this month")} value={data.monthlyStudents} icon={IconSchool} tone="yellow" />
          <StatCard label={tr("ساعات الحصة المتبقية", "Remaining hours")} value={data.hourHours} icon={IconHourglass} tone="sky" />
          <StatCard label={tr("نهاية الاشتراك", "Subscription end")} value={ends ? formatDate(data.subscriptionEndsAt, locale) : "—"} icon={IconCreditCard} tone="purple"
            hint={daysLeft == null ? undefined : daysLeft >= 0 ? tr(`بعد ${daysLeft} يوماً`, `In ${daysLeft} days`) : tr("منتهٍ", "Ended")} />
        </div>
      )}

      {courses.length > 0 ? (
        <section className="stack">
          <div className="row"><h2 style={{ fontSize: "var(--fs-xl)" }}>{tr("الدورات", "Courses")}</h2><span className="spacer" />{can("/courses") ? <ButtonLink to="/courses" variant="ghost" size="sm" iconEnd={IconArrowRight}>{tr("كل الدورات", "All courses")}</ButtonLink> : null}</div>
          <CoverTiles rows={courses.slice(0, 8).map((row) => ({ id: row.id, title: row.title }))} href={(id) => `/courses/${id}`} emptyTitle="" />
        </section>
      ) : null}
    </div>
  )
}

/* ---------------- Courses ---------------- */

type Catalog = { subjects: Row[]; grades: Row[]; sections: Row[] }

function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog>({ subjects: [], grades: [], sections: [] })
  useEffect(() => { api<Catalog>("/api/teacher/catalog").then(setCatalog).catch(() => undefined) }, [])
  return catalog
}

type CourseForm = { title: string; description: string; subjectId: string; gradeId: string; sectionId: string }
const emptyCourse: CourseForm = { title: "", description: "", subjectId: "", gradeId: "", sectionId: "" }

function CourseFields({ catalog, value, onChange, withCover }: { catalog: Catalog; value: CourseForm; onChange: (next: Partial<CourseForm>) => void; withCover?: boolean }) {
  const { tr } = useI18n()
  const options = (rows: Row[]) => [{ value: "", label: "—" }, ...rows.map((row) => ({ value: row.id, label: row.name }))]
  return (
    <div className="form">
      <FormSection step={1} title={tr("الأساسيات", "Basics")} sub={tr("اسم الدورة ووصف يظهر للطالب في التطبيق", "The name and the description students see in the app")}>
        <TextField label={tr("عنوان الدورة", "Course title")} value={value.title} onChange={(event) => onChange({ title: event.target.value })} placeholder={tr("مثال: الفيزياء للسادس العلمي", "e.g. Physics, grade 12")} />
        <TextArea label={tr("وصف الدورة", "Description")} optional rows={4} value={value.description} onChange={(event) => onChange({ description: event.target.value })} />
      </FormSection>
      <FormSection step={2} title={tr("التصنيف", "Classification")} sub={tr("حتى تظهر الدورة للطلاب المناسبين", "So the right students find the course")}>
        <Fields>
          <Select label={tr("المادة", "Subject")} value={value.subjectId} onChange={(next) => onChange({ subjectId: next })} options={options(catalog.subjects)} />
          <Select label={tr("المرحلة", "Grade")} value={value.gradeId} onChange={(next) => onChange({ gradeId: next })} options={options(catalog.grades)} />
          <Select label={tr("الفرع", "Section")} value={value.sectionId} onChange={(next) => onChange({ sectionId: next })} options={options(catalog.sections)} />
        </Fields>
      </FormSection>
      {withCover ? (
        <FormSection step={3} title={tr("غلاف الدورة", "Cover")} sub={tr("صورة تظهر على بطاقة الدورة في التطبيق", "The picture on the course card in the app")}>
          <FileDrop label={tr("صورة الغلاف", "Cover image")} name="cover" accept="image/png,image/jpeg,image/webp" hint={tr("PNG أو JPEG أو WEBP، يفضّل بنسبة 16:9", "PNG, JPEG or WEBP, 16:9 works best")} />
        </FormSection>
      ) : null}
    </div>
  )
}

function Courses() {
  const { tr } = useI18n()
  const [form, setForm] = useState<CourseForm>(emptyCourse)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState("")
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState(false)
  const catalog = useCatalog()
  const navigate = useNavigate()
  const toast = useToast()
  const create = <Button variant="primary" icon={IconPlus} onClick={() => { setError(""); setOpen(true) }}>{tr("دورة جديدة", "New course")}</Button>
  return (
    <Screen lede={tr("أنشئ الدورة بغلافها ووصفها، ثم افتحها لترتيب الفصول والدروس.", "Create a course with its cover and description, then open it to arrange chapters and lessons.")} actions={create}>
      <CourseList tick={tick} action={create} />
      <Dialog open={open} onClose={() => setOpen(false)} title={tr("دورة جديدة", "New course")} sub={tr("تُحفظ كلها دفعة واحدة، وتقدر تعدّلها بعدين.", "Saved in one go. You can edit it later.")} icon={IconPresentation} tone="green" size="lg" busy={busy}
        onSubmit={async (event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          setError("")
          if (!form.title.trim()) { setError(tr("اكتب عنوان الدورة", "Write the course title")); return }
          setBusy(true)
          try {
            const created = await api<{ id: string }>("/api/teacher/courses", { method: "POST", body: JSON.stringify({ title: form.title.trim(), description: form.description || null, subjectId: form.subjectId || null, gradeId: form.gradeId || null, sectionId: form.sectionId || null }) })
            const cover = data.get("cover")
            if (cover instanceof File && cover.size > 0) {
              const upload = new FormData()
              upload.set("cover", cover)
              await api(`/api/teacher/courses/${created.id}/cover`, { method: "POST", body: upload }).catch(() => toast.error(tr("أُنشئت الدورة لكن تعذّر رفع الغلاف", "Course created but the cover upload failed")))
            }
            setForm(emptyCourse); setTick((value) => value + 1); setOpen(false)
            toast.success(tr("أُنشئت الدورة", "Course created")); celebrate()
            navigate(`/courses/${created.id}`)
          } catch (reason) { setError(reason instanceof Error ? reason.message : "") } finally { setBusy(false) }
        }}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{tr("إلغاء", "Cancel")}</Button><Button variant="primary" type="submit" busy={busy}>{tr("إنشاء الدورة", "Create course")}</Button></>}>
        {error ? <Alert tone="bad">{error}</Alert> : null}
        <CourseFields catalog={catalog} value={form} onChange={(next) => setForm({ ...form, ...next })} withCover />
      </Dialog>
    </Screen>
  )
}

function CourseList({ tick = 0, action }: { tick?: number; action?: ReactNode }) {
  const { tr } = useI18n()
  const [rows, setRows] = useState<Row[] | null>(null)
  useEffect(() => { api<{ items: Row[] }>("/api/teacher/courses").then((page) => setRows(page.items ?? [])).catch(() => setRows([])) }, [tick])
  if (rows === null) return <div className="tiles">{Array.from({ length: 4 }).map((_, i) => <Card key={i} pad><Skeleton lines={2} block /></Card>)}</div>
  return <CoverTiles rows={rows.map((row) => ({ id: row.id, title: row.title, image: fileUrl(row.coverFileId), meta: row.description ? String(row.description).slice(0, 70) : undefined }))} href={(id) => `/courses/${id}`} emptyTitle={tr("لا توجد دورات بعد", "No courses yet")} emptyHint={tr("دورتك الأولى تبدأ بعنوان وغلاف.", "Your first course starts with a title and a cover.")} emptyAction={action} />
}

type CourseInfo = { id: string; title: string; description: string | null; subjectId: string | null; gradeId: string | null; sectionId: string | null; coverUrl: string | null; chapters: number; lessons: number; freeLessons: number }

function CourseHead({ id, refresh }: { id: string; refresh: number }) {
  const { tr } = useI18n()
  const toast = useToast()
  const catalog = useCatalog()
  const [info, setInfo] = useState<CourseInfo | null>(null)
  const [version, setVersion] = useState(0)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<CourseForm>(emptyCourse)
  const save = useAction()
  useEffect(() => { api<CourseInfo>(`/api/teacher/courses/${id}`).then(setInfo).catch(() => setInfo(null)) }, [id, version, refresh])
  async function changeCover(file: File | undefined) {
    if (!file) return
    const upload = new FormData()
    upload.set("cover", file)
    try { await api(`/api/teacher/courses/${id}/cover`, { method: "POST", body: upload }); setVersion((value) => value + 1); toast.success(tr("تم تحديث الغلاف", "Cover updated")) }
    catch (reason) { toast.error(reason instanceof Error ? reason.message : "") }
  }
  if (!info) return <Card pad><Skeleton lines={3} block /></Card>
  const names = [catalog.subjects.find((row) => row.id === info.subjectId)?.name, catalog.grades.find((row) => row.id === info.gradeId)?.name, catalog.sections.find((row) => row.id === info.sectionId)?.name].filter(Boolean)
  return (
    <Card className="studio-head">
      <div className="studio-cover">
        <CoverImage src={info.coverUrl ?? undefined} seed={info.title} />
        <label className="studio-cover-btn">
          <IconPhoto size={16} aria-hidden="true" />{tr("تغيير الغلاف", "Change cover")}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { changeCover(event.target.files?.[0]); event.target.value = "" }} />
        </label>
      </div>
      <div className="studio-info">
        <h2>{info.title}</h2>
        {names.length ? <p className="muted">{names.join(" · ")}</p> : null}
        <p>{info.description || tr("لا يوجد وصف بعد. أضف وصفاً يشرح للطالب ماذا سيتعلم.", "No description yet. Tell students what they will learn.")}</p>
        <div className="studio-stats">
          <Badge plain>{info.chapters} {tr("فصل", "chapters")}</Badge>
          <Badge plain>{info.lessons} {tr("درس", "lessons")}</Badge>
          <Badge plain tone="ok">{info.freeLessons} {tr("مجاني", "free")}</Badge>
        </div>
        <div><Button variant="primary" size="sm" icon={IconPencil} onClick={() => { setForm({ title: info.title, description: info.description ?? "", subjectId: info.subjectId ?? "", gradeId: info.gradeId ?? "", sectionId: info.sectionId ?? "" }); setEditing(true) }}>{tr("تعديل بيانات الدورة", "Edit course")}</Button></div>
      </div>
      <Dialog open={editing} onClose={() => setEditing(false)} title={tr("تعديل الدورة", "Edit course")} icon={IconPencil} tone="green" size="lg" busy={save.busy}
        onSubmit={async (event) => {
          event.preventDefault()
          if (await save.run(() => api(`/api/teacher/courses/${id}`, { method: "PUT", body: JSON.stringify({ title: form.title, description: form.description, subjectId: form.subjectId || null, gradeId: form.gradeId || null, sectionId: form.sectionId || null }) }), tr("حُفظت التعديلات", "Changes saved"))) { setEditing(false); setVersion((value) => value + 1) }
        }}
        footer={<><Button variant="ghost" onClick={() => setEditing(false)} disabled={save.busy}>{tr("إلغاء", "Cancel")}</Button><Button variant="primary" type="submit" busy={save.busy}>{tr("حفظ", "Save")}</Button></>}>
        <CourseFields catalog={catalog} value={form} onChange={(next) => setForm({ ...form, ...next })} />
      </Dialog>
    </Card>
  )
}

function CourseDesk() {
  const { id = "" } = useParams()
  const { tr } = useI18n()
  const [chapters, setChapters] = useState<Row[] | null>(null)
  const [title, setTitle] = useState("")
  const [count, setCount] = useState(1)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [askFormat, setAskFormat] = useState(false)
  const [openChapter, setOpenChapter] = useState<string | null>(null)
  const [tickHead, setTickHead] = useState(0)
  const toast = useToast()
  const add = useAction()
  const codes = useAction()
  async function load() { setChapters(await api(`/api/teacher/courses/${id}/chapters`)); setTickHead((value) => value + 1) }
  useEffect(() => { load().catch(() => setChapters([])) }, [id])
  return (
    <Screen title={tr("محتوى الدورة", "Course studio")} lede={tr("الفصول والدروس في الاستوديو، وتوزيع الأكواد في الجانب.", "Chapters and lessons stay in the studio. Codes sit beside them.")}
      actions={<ButtonLink to="/courses" variant="ghost" icon={IconPresentation}>{tr("كل الدورات", "All courses")}</ButtonLink>}>
      <CourseHead id={id} refresh={tickHead} />
      <div className="with-aside">
        <div className="stack">
          <Card as="form" onSubmit={async () => {
            if (await add.run(async () => { await api("/api/teacher/chapters", { method: "POST", body: JSON.stringify({ courseId: id, title }) }); setTitle(""); await load() }, tr("أُضيف الفصل", "Chapter added"))) celebrate()
          }}>
            <div className="card-body" style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 260px" }}><TextField label={tr("فصل جديد", "New chapter")} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={tr("مثال: الفصل الأول", "e.g. Chapter one")} /></div>
              <Button variant="primary" type="submit" icon={IconPlus} busy={add.busy}>{tr("إضافة فصل", "Add chapter")}</Button>
            </div>
          </Card>
          {chapters === null ? <Card pad><Skeleton lines={4} /></Card> : chapters.length === 0
            ? <Card><EmptyState scene="books" title={tr("لا توجد فصول بعد", "No chapters yet")} hint={tr("أضف فصلاً ثم ضع فيه الدروس.", "Add a chapter, then put lessons in it.")} /></Card>
            : chapters.map((chapter, index) => <Chapter key={chapter.id} chapter={chapter} index={index} open={openChapter === chapter.id || (openChapter === null && index === 0)} onToggle={() => setOpenChapter(openChapter === chapter.id ? "" : chapter.id)} />)}
        </div>
        <aside>
          <Card as="form" onSubmit={async () => {
            await codes.run(async () => {
              const result = await api<{ remaining: number }>(`/api/teacher/codes?courseId=${id}`, { method: "POST", body: JSON.stringify({ count }) })
              setRemaining(result.remaining)
              toast.success(`${tr("المتبقي", "Remaining")}: ${result.remaining}`)
            })
          }}>
            <CardHead title={tr("الأكواد", "Codes")} sub={tr("كل كود يفتح الدورة لطالب واحد", "Each code opens the course for one student")} icon={IconTicket} tone="yellow" />
            <div className="card-body form">
              <TextField type="number" min={1} label={tr("عدد الأكواد", "Number of codes")} help={tr("الحد 100 في المرة", "Up to 100 at a time")} value={count} onChange={(event) => setCount(Number(event.target.value))} />
              {remaining != null ? <Alert tone="info">{tr("المتبقي", "Remaining")}: <strong className="num">{remaining}</strong></Alert> : null}
            </div>
            <div className="card-foot">
              <Button variant="ghost" icon={IconDownload} onClick={() => download(`/api/teacher/courses/${id}/codes/export`, "tovi-codes.xlsx").catch((reason) => toast.error(reason.message))}>{tr("تنزيل الجدول", "Download spreadsheet")}</Button>
              <span className="spacer" />
              <Button variant="primary" type="submit" icon={IconBolt} busy={codes.busy}>{tr("توليد", "Generate")}</Button>
            </div>
          </Card>
          <div className="danger-zone">
            <h3><IconAlertTriangle size={18} />{tr("منطقة حساسة", "Danger zone")}</h3>
            <p>{tr("تهيئة الدورة تعيد ضبط التسجيلات.", "Formatting the course resets enrollments.")}</p>
            <div><Button variant="danger-soft" onClick={() => setAskFormat(true)}>{tr("تهيئة الدورة", "Format course")}</Button></div>
          </div>
        </aside>
      </div>
      <ConfirmDialog open={askFormat} onClose={() => setAskFormat(false)} title={tr("تهيئة الدورة", "Format course")} body={tr("سيُعاد ضبط تسجيلات هذه الدورة.", "Enrollments on this course will be reset.")} confirmLabel={tr("تهيئة", "Format")}
        onConfirm={async () => {
          try { await api(`/api/teacher/courses/${id}/format`, { method: "POST" }); toast.success(tr("تمت إعادة ضبط التسجيلات", "Enrollments were reset")); setAskFormat(false) }
          catch (reason) { toast.error(reason instanceof Error ? reason.message : "") }
        }} />
    </Screen>
  )
}

function Chapter({ chapter, index, open, onToggle }: { chapter: Row; index: number; open: boolean; onToggle: () => void }) {
  const { tr } = useI18n()
  const [lessons, setLessons] = useState<Row[]>([])
  const [title, setTitle] = useState("")
  const [video, setVideo] = useState("")
  const [free, setFree] = useState("paid")
  const [editing, setEditing] = useState<Row | null>(null)
  const [draft, setDraft] = useState({ title: "", video: "", free: "paid" })
  const save = useAction()
  const add = useAction()
  const toast = useToast()
  useEffect(() => { if (editing) setDraft({ title: editing.title ?? "", video: editing.videoReference ?? "", free: editing.isFree ? "free" : "paid" }) }, [editing])
  async function load() { setLessons(await api(`/api/teacher/chapters/${chapter.id}/lessons`)) }
  useEffect(() => { load().catch(() => setLessons([])) }, [chapter.id])
  async function move(from: number, to: number) {
    const ids = lessons.map((item) => item.id)
    ;[ids[from], ids[to]] = [ids[to], ids[from]]
    try { await api(`/api/teacher/chapters/${chapter.id}/lessons/order`, { method: "PUT", body: JSON.stringify({ lessonIds: ids }) }); await load() }
    catch (reason) { toast.error(reason instanceof Error ? reason.message : "") }
  }
  return (
    <div className={open ? "acc open" : "acc"}>
      <button type="button" className="acc-head" aria-expanded={open} onClick={onToggle}>
        <span className="index-badge tone-green">{index + 1}</span>
        <h3>{chapter.title}</h3>
        <Badge plain>{lessons.length} {tr("درس", "lessons")}</Badge>
        <IconChevronDown size={20} className="chev" aria-hidden="true" />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div className="acc-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }} style={{ overflow: "hidden" }}>
            <div className="list">
              {lessons.length === 0 ? <EmptyState compact scene="books" title={tr("لا دروس في هذا الفصل", "No lessons in this chapter")} /> : lessons.map((lesson, i) => (
                <div key={lesson.id} className="list-item">
                  <span className="index-badge">{i + 1}</span>
                  <div className="li-main"><strong>{lesson.title}</strong>{lesson.videoReference ? <small><IconMovie size={13} style={{ display: "inline", verticalAlign: "-2px" }} /> {lesson.videoReference}</small> : null}</div>
                  <Badge plain tone={lesson.isFree ? "ok" : "wait"}>{lesson.isFree ? tr("مجاني", "Free") : tr("بكود", "Code")}</Badge>
                  <div className="li-actions">
                    <IconButton icon={IconPencil} size="sm" label={tr("تعديل الدرس", "Edit lesson")} onClick={() => setEditing(lesson)} />
                    <IconButton icon={IconArrowUp} size="sm" label={tr("تقديم", "Move up")} disabled={i === 0} onClick={() => move(i - 1, i)} />
                    <IconButton icon={IconArrowDown} size="sm" label={tr("تأخير", "Move down")} disabled={i === lessons.length - 1} onClick={() => move(i, i + 1)} />
                  </div>
                </div>
              ))}
            </div>
            <form className="inner" style={{ borderTop: "1px solid var(--line-soft)", background: "var(--surface-2)" }} onSubmit={async (event) => {
              event.preventDefault()
              if (await add.run(async () => { await api("/api/teacher/lessons", { method: "POST", body: JSON.stringify({ chapterId: chapter.id, title, videoReference: video || null, isFree: free === "free" }) }); setTitle(""); setVideo(""); setFree("paid"); await load() }, tr("أُضيف الدرس", "Lesson added"))) celebrate(event.currentTarget)
            }}>
              <div className="inline-add">
                <TextField label={tr("درس جديد", "New lesson")} value={title} onChange={(event) => setTitle(event.target.value)} />
                <TextField label={tr("مرجع الفيديو", "Video reference")} optional icon={IconMovie} value={video} onChange={(event) => setVideo(event.target.value)} dir="ltr" />
                <Segmented label={tr("الوصول", "Access")} value={free} onChange={setFree} options={[{ value: "paid", label: tr("بكود", "With code") }, { value: "free", label: tr("مجاني", "Free") }]} />
                <div><Button type="submit" icon={IconPlus} busy={add.busy}>{tr("إضافة", "Add")}</Button></div>
              </div>
            </form>
            <Dialog open={editing !== null} onClose={() => setEditing(null)} title={tr("تعديل الدرس", "Edit lesson")} icon={IconPencil} tone="green" busy={save.busy}
              onSubmit={async (event) => {
                event.preventDefault()
                if (!editing) return
                if (await save.run(() => api(`/api/teacher/lessons/${editing.id}`, { method: "PUT", body: JSON.stringify({ title: draft.title, videoReference: draft.video, isFree: draft.free === "free" }) }), tr("حُفظ الدرس", "Lesson saved"))) { setEditing(null); await load() }
              }}
              footer={<><Button variant="ghost" onClick={() => setEditing(null)} disabled={save.busy}>{tr("إلغاء", "Cancel")}</Button><Button variant="primary" type="submit" busy={save.busy}>{tr("حفظ", "Save")}</Button></>}>
              <div className="form">
                <TextField label={tr("عنوان الدرس", "Lesson title")} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
                <TextField label={tr("مرجع الفيديو", "Video reference")} optional icon={IconMovie} value={draft.video} onChange={(event) => setDraft({ ...draft, video: event.target.value })} dir="ltr" />
                <Segmented block label={tr("الوصول", "Access")} value={draft.free} onChange={(value) => setDraft({ ...draft, free: value })} options={[{ value: "paid", label: tr("بكود", "With code") }, { value: "free", label: tr("مجاني", "Free") }]} />
              </div>
            </Dialog>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}

/* ---------------- Summaries ---------------- */

function Summaries() {
  const { tr } = useI18n()
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [tick, setTick] = useState(0)
  const { busy, run } = useAction()
  return (
    <Screen lede={tr("ملخصات مكتوبة تُفتح بالأكواد مثل الدورات.", "Written summaries, opened with codes like courses.")}>
      <div className="with-aside">
        <Resource key={tick} path="/api/teacher/summaries" title={tr("المحفوظ", "Saved")} heading={tr("الملخصات المحفوظة", "Saved summaries")} columns={[{ key: "title", label: tr("العنوان", "Title"), render: (row) => <span className="cell-main"><span className="index-badge tone-yellow"><IconNotes size={16} /></span>{String(row.title ?? "")}</span> }]} />
        <aside>
          <Card as="form" onSubmit={async (event) => {
            const target = event.currentTarget
            if (await run(async () => { await api("/api/teacher/summaries", { method: "POST", body: JSON.stringify({ title, body }) }); setTitle(""); setBody(""); setTick((value) => value + 1) }, tr("حُفظ الملخص", "Summary saved"))) celebrate(target)
          }}>
            <CardHead title={tr("ملخص جديد", "New summary")} icon={IconNotes} tone="yellow" />
            <div className="card-body form">
              <TextField label={tr("العنوان", "Title")} value={title} onChange={(event) => setTitle(event.target.value)} />
              <TextArea label={tr("النص", "Body")} value={body} onChange={(event) => setBody(event.target.value)} rows={8} />
            </div>
            <div className="card-foot"><span className="spacer" /><Button variant="primary" type="submit" icon={IconDeviceFloppy} busy={busy}>{tr("حفظ الملخص", "Save summary")}</Button></div>
          </Card>
        </aside>
      </div>
    </Screen>
  )
}

/* ---------------- Exams ---------------- */

function Exams() {
  const { tr } = useI18n()
  const [courses, setCourses] = useState<Row[]>([])
  const [chapters, setChapters] = useState<Row[]>([])
  const [lessons, setLessons] = useState<Row[]>([])
  const [groups, setGroups] = useState<Row[]>([])
  const [courseId, setCourseId] = useState("")
  const [chapterId, setChapterId] = useState("")
  const [lessonId, setLessonId] = useState("")
  const [title, setTitle] = useState("")
  const [mark, setMark] = useState(100)
  const [endDate, setEndDate] = useState("")
  const [groupIds, setGroupIds] = useState<string[]>([])
  const [revision, setRevision] = useState(0)
  const [open, setOpen] = useState(false)
  const { busy, run } = useAction()
  useEffect(() => { api<{ items: Row[] }>("/api/teacher/courses").then((page) => setCourses(page.items ?? [])).catch(() => setCourses([])) }, [])
  useEffect(() => { api<Row[] | { items: Row[] }>("/api/teacher/groups").then((data) => setGroups(list(data))).catch(() => setGroups([])) }, [])
  useEffect(() => {
    if (!courseId) { setChapters([]); return }
    api<Row[]>(`/api/teacher/courses/${courseId}/chapters`).then(setChapters).catch(() => setChapters([]))
  }, [courseId])
  useEffect(() => {
    if (!chapterId) { setLessons([]); return }
    api<Row[]>(`/api/teacher/chapters/${chapterId}/lessons`).then(setLessons).catch(() => setLessons([]))
  }, [chapterId])
  const query = new URLSearchParams()
  if (courseId) query.set("courseId", courseId)
  if (chapterId) query.set("chapterId", chapterId)
  if (lessonId) query.set("lessonId", lessonId)
  const none = { value: "", label: tr("الكل", "All") }
  const placement = (
    <Fields>
      <Select label={tr("الدورة", "Course")} value={courseId} onChange={(value) => { setCourseId(value); setChapterId(""); setLessonId("") }} options={[none, ...courses.map((row) => ({ value: row.id, label: row.title }))]} />
      <Select label={tr("الفصل", "Chapter")} value={chapterId} disabled={!courseId} onChange={(value) => { setChapterId(value); setLessonId("") }} options={[none, ...chapters.map((row) => ({ value: row.id, label: row.title }))]} />
      <Select label={tr("الدرس", "Lesson")} value={lessonId} disabled={!chapterId} onChange={setLessonId} options={[none, ...lessons.map((row) => ({ value: row.id, label: row.title }))]} />
    </Fields>
  )
  return (
    <Screen lede={tr("الاختبارات حسب الدورة والفصل والدرس.", "Exams by course, chapter, and lesson.")} actions={<Button variant="primary" icon={IconPlus} onClick={() => setOpen(true)}>{tr("اختبار جديد", "New exam")}</Button>}>
      <Card>
        <CardHead title={tr("تصفية", "Filter")} sub={tr("الاختيار نفسه يحدد مكان الاختبار الجديد", "The same selection places a new exam")} />
        <div className="card-body">{placement}</div>
      </Card>
      <ExamLinks query={`${query.toString()}&revision=${revision}`} action={<Button variant="primary" icon={IconPlus} onClick={() => setOpen(true)}>{tr("اختبار جديد", "New exam")}</Button>} />
      <Dialog open={open} onClose={() => setOpen(false)} title={tr("اختبار جديد", "New exam")} icon={IconClipboardCheck} tone="coral" size="lg" busy={busy}
        onSubmit={async (event) => {
          event.preventDefault()
          const ok = await run(() => api("/api/teacher/exams", { method: "POST", body: JSON.stringify({ title, mark, endDate: new Date(endDate).toISOString(), courseId: courseId || null, chapterId: chapterId || null, lessonId: lessonId || null, groupIds }) }), tr("حُفظ الاختبار", "Exam saved"))
          if (ok) { setRevision((value) => value + 1); setOpen(false); celebrate() }
        }}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{tr("إلغاء", "Cancel")}</Button><Button variant="primary" type="submit" busy={busy}>{tr("حفظ الاختبار", "Save exam")}</Button></>}>
        <div className="form">
          <FormSection step={1} title={tr("الأساسيات", "Basics")}>
            <Fields>
              <TextField className="span-all" label={tr("عنوان الاختبار", "Exam title")} value={title} onChange={(event) => setTitle(event.target.value)} />
              <TextField type="number" label={tr("الدرجة", "Mark")} help={tr("الحد 100", "Max 100")} value={mark} onChange={(event) => setMark(Number(event.target.value))} />
              <DateTimeField label={tr("تاريخ الانتهاء", "End")} value={endDate} onChange={setEndDate} required />
            </Fields>
          </FormSection>
          <FormSection step={2} title={tr("المكان", "Placement")} sub={tr("اختياري: دورة ثم فصل ثم درس", "Optional: course, then chapter, then lesson")}>{placement}</FormSection>
          <FormSection step={3} title={tr("المجموعات", "Groups")}>
            <ChoiceChips label={tr("المجموعات المستهدفة", "Target groups")} options={groups.map((row) => ({ value: row.id, label: row.name }))} selected={groupIds} onChange={setGroupIds} emptyText={tr("لا توجد مجموعات بعد", "No groups yet")} />
          </FormSection>
        </div>
      </Dialog>
    </Screen>
  )
}

function ExamLinks({ query, action }: { query: string; action: ReactNode }) {
  const { tr, lang } = useI18n()
  const [rows, setRows] = useState<Row[] | null>(null)
  useEffect(() => { api<{ items: Row[] }>(`/api/teacher/exams?${query}`).then((page) => setRows(page.items ?? [])).catch(() => setRows([])) }, [query])
  if (rows === null) return <div className="tiles">{Array.from({ length: 3 }).map((_, i) => <Card key={i} pad><Skeleton lines={2} block /></Card>)}</div>
  return <CoverTiles scene="calendar" rows={rows.map((row) => ({ id: row.id, title: row.title, meta: <>{enumText(String(row.status ?? ""), lang)} · {tr("الدرجة", "Mark")} <span className="num">{row.mark}</span></> }))} href={(id) => `/exams/${id}`} emptyTitle={tr("لا توجد اختبارات هنا", "No exams here")} emptyHint={tr("غيّر التصفية أو أنشئ اختباراً.", "Change the filter or create an exam.")} emptyAction={action} />
}

function ExamDesk() {
  const { id = "" } = useParams()
  const { tr, lang } = useI18n()
  const [questions, setQuestions] = useState<Row[] | null>(null)
  const [text, setText] = useState("")
  const [mark, setMark] = useState(10)
  const [type, setType] = useState("OpenEnded")
  const [correct, setCorrect] = useState("true")
  const [removing, setRemoving] = useState<Row | null>(null)
  const toast = useToast()
  const { busy, run } = useAction()
  async function load() { setQuestions(await api(`/api/teacher/exams/${id}/questions`)) }
  useEffect(() => { load().catch(() => setQuestions([])) }, [id])
  const typeTone: Record<string, string> = { OpenEnded: "purple", MultipleChoice: "sky", TrueFalse: "yellow" }
  return (
    <Screen title={tr("أسئلة الاختبار", "Exam questions")} lede={tr("أضف الأسئلة بأنواعها الثلاثة. الدرجة لكل سؤال حدها 100.", "Add questions of three types. Each question is worth up to 100.")}
      actions={<Button icon={IconDownload} onClick={() => download(`/api/teacher/exams/${id}/codes/export`, "tovi-codes.xlsx").catch((reason) => toast.error(reason.message))}>{tr("تنزيل أكواد الاختبار", "Download exam codes")}</Button>}>
      <div className="with-aside">
        <Card>
          <CardHead title={tr("الأسئلة", "Questions")} sub={questions ? `${questions.length} ${tr("سؤال", "questions")}` : undefined} icon={IconQuestionMark} tone="coral" />
          {questions === null ? <div className="card-body"><Skeleton lines={5} /></div> : questions.length === 0 ? <EmptyState scene="search" title={tr("لا أسئلة بعد", "No questions yet")} hint={tr("أضف أول سؤال من النموذج.", "Add the first question from the form.")} /> : (
            <div className="list">
              {questions.map((question, index) => (
                <motion.div key={question.id} className="list-item" layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <span className={`index-badge tone-${typeTone[question.type] ?? "navy"}`}>{index + 1}</span>
                  <div className="li-main"><strong style={{ whiteSpace: "pre-wrap" }}>{question.text}</strong><small>{enumText(String(question.type), lang)} · {tr("الدرجة", "Mark")} <span className="num">{question.mark}</span></small></div>
                  <IconButton icon={IconTrash} size="sm" tone="danger" label={tr("حذف", "Delete")} onClick={() => setRemoving(question)} />
                </motion.div>
              ))}
            </div>
          )}
        </Card>
        <aside>
          <Card as="form" onSubmit={async (event) => {
            const target = event.currentTarget
            const body: Record<string, unknown> = { type, text, mark }
            if (type === "TrueFalse") body.correct = correct === "true"
            if (type === "MultipleChoice") body.options = [{ text: "أ", correct: true }, { text: "ب", correct: false }]
            if (await run(async () => { await api(`/api/teacher/exams/${id}/questions`, { method: "POST", body: JSON.stringify(body) }); await load() }, tr("أُضيف السؤال", "Question added"))) { setText(""); celebrate(target) }
          }}>
            <CardHead title={tr("سؤال جديد", "New question")} icon={IconPlus} tone="green" />
            <div className="card-body form">
              <Segmented block label={tr("النوع", "Type")} value={type} onChange={setType} options={[
                { value: "OpenEnded", label: tr("مقالي", "Open") },
                { value: "MultipleChoice", label: tr("اختيارات", "Choice") },
                { value: "TrueFalse", label: tr("صح/خطأ", "True/False") },
              ]} />
              <TextArea label={tr("نص السؤال", "Question")} value={text} onChange={(event) => setText(event.target.value)} />
              <TextField type="number" label={tr("درجة السؤال", "Question mark")} help={tr("الحد 100", "Max 100")} value={mark} onChange={(event) => setMark(Number(event.target.value))} />
              {type === "TrueFalse" ? <Segmented block label={tr("الإجابة الصحيحة", "Correct answer")} value={correct} onChange={setCorrect} options={[{ value: "true", label: tr("صح", "True"), icon: IconCheck }, { value: "false", label: tr("خطأ", "False"), icon: IconX }]} /> : null}
              {type === "MultipleChoice" ? <Alert tone="info">{tr("يُحفظ خياران: أ صحيح، وب غير صحيح.", "Two options are saved: أ is correct, ب is not.")}</Alert> : null}
            </div>
            <div className="card-foot"><span className="spacer" /><Button variant="primary" type="submit" icon={IconPlus} busy={busy}>{tr("إضافة سؤال", "Add question")}</Button></div>
          </Card>
        </aside>
      </div>
      <ConfirmDialog open={removing !== null} onClose={() => setRemoving(null)} title={tr("حذف السؤال", "Delete question")} body={removing?.text} confirmLabel={tr("حذف", "Delete")}
        onConfirm={async () => {
          if (!removing) return
          try { await api(`/api/teacher/questions/${removing.id}`, { method: "DELETE" }); await load(); setRemoving(null); toast.success(tr("حُذف السؤال", "Question deleted")) }
          catch (reason) { toast.error(reason instanceof Error ? reason.message : "") }
        }} />
    </Screen>
  )
}

/* ---------------- Groups ---------------- */

function Groups() {
  const { tr } = useI18n()
  const [name, setName] = useState("")
  const [tick, setTick] = useState(0)
  const { busy, run } = useAction()
  return (
    <Screen lede={tr("مجموعات الطلاب التي تستهدفها الاختبارات.", "Student groups that exams can target.")}>
      <Card as="form" onSubmit={async (event) => {
        const target = event.currentTarget
        if (await run(async () => { await api("/api/teacher/groups", { method: "POST", body: JSON.stringify({ name }) }); setName(""); setTick((value) => value + 1) }, tr("أُنشئت المجموعة", "Group created"))) celebrate(target)
      }}>
        <div className="card-body" style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}><TextField label={tr("اسم المجموعة", "Group")} icon={IconUsersGroup} value={name} onChange={(event) => setName(event.target.value)} /></div>
          <Button variant="primary" type="submit" icon={IconPlus} busy={busy}>{tr("إنشاء", "Create")}</Button>
        </div>
      </Card>
      <Resource key={tick} path="/api/teacher/groups" title={tr("المجموعات", "Groups")} columns={[{ key: "name", label: tr("الاسم", "Name"), render: (row) => <span className="cell-main"><span className="index-badge tone-sky"><IconUsersGroup size={16} /></span>{String(row.name ?? "")}</span> }]} />
    </Screen>
  )
}

/* ---------------- Assistants and staff ---------------- */

function Staff() {
  const { tr } = useI18n()
  const empty = { firstName: "", lastName: "", phone: "", password: "", style: "Assistant", groupName: "" }
  const [form, setForm] = useState(empty)
  const [selected, setSelected] = useState<string[]>([])
  const [tick, setTick] = useState(0)
  const [open, setOpen] = useState(false)
  const { busy, run } = useAction()
  return (
    <Screen title={tr("المساعدون والموظفون", "Assistants and staff")} lede={tr("حسابات تعمل معك بصلاحيات تختارها.", "Accounts that work with you, with the permissions you choose.")}
      actions={<Button variant="primary" icon={IconUserPlus} onClick={() => setOpen(true)}>{tr("حساب جديد", "New account")}</Button>}>
      <Resource key={tick} path="/api/teacher/employees" title={tr("الموظفون", "Employees")} columns={[
        { key: "firstName", label: tr("الاسم", "Name"), render: (row) => <span className="cell-main"><Avatar name={String(row.firstName ?? "?")} />{String(row.firstName ?? "")}</span> },
        { key: "phone", label: tr("الهاتف", "Phone"), render: (row) => <span dir="ltr" className="num">{String(row.phone ?? "—")}</span> },
        { key: "employeeStyle", label: tr("النوع", "Style"), render: (row) => <StatusBadge value={row.employeeStyle} /> },
      ]} />
      <Dialog open={open} onClose={() => setOpen(false)} title={tr("حساب جديد", "New account")} icon={IconUserPlus} tone="purple" size="lg" busy={busy}
        onSubmit={async (event) => {
          event.preventDefault()
          const ok = await run(async () => {
            let groupId: string | undefined
            if (form.style === "Staff") {
              const group = await api<{ id: string }>("/api/teacher/permission-groups", { method: "POST", body: JSON.stringify({ name: form.groupName || form.firstName, permissions: selected }) })
              groupId = group.id
            }
            await api("/api/teacher/employees", { method: "POST", body: JSON.stringify({ ...form, style: form.style, permissions: form.style === "Assistant" ? selected : [], groupId }) })
          }, tr("تم إنشاء الحساب والصلاحيات على الخادم", "Account and permissions were saved on the server"))
          if (ok) { setTick((value) => value + 1); setOpen(false); setForm(empty); setSelected([]); celebrate() }
        }}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{tr("إلغاء", "Cancel")}</Button><Button variant="primary" type="submit" busy={busy}>{tr("حفظ", "Save")}</Button></>}>
        <div className="form">
          <FormSection step={1} title={tr("الحساب", "Account")}>
            <Fields>
              <TextField label={tr("الاسم", "First")} value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} />
              <TextField label={tr("اللقب", "Last")} value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} />
              <TextField label={tr("الهاتف", "Phone")} value={form.phone} inputMode="tel" dir="ltr" onChange={(event) => setForm({ ...form, phone: event.target.value })} />
              <TextField type="password" label={tr("كلمة المرور", "Password")} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} autoComplete="new-password" />
            </Fields>
          </FormSection>
          <FormSection step={2} title={tr("الدور", "Role")} sub={tr("المساعد يأخذ الصلاحيات مباشرة، والموظف يأخذها عبر مجموعة.", "An assistant gets permissions directly. An employee gets them through a group.")}>
            <Segmented block label={tr("النوع", "Style")} value={form.style} onChange={(value) => setForm({ ...form, style: value })} options={[{ value: "Assistant", label: tr("مساعد", "Assistant") }, { value: "Staff", label: tr("موظف", "Employee") }]} />
            {form.style === "Staff" ? <TextField label={tr("اسم مجموعة الصلاحيات", "Permission group")} value={form.groupName} onChange={(event) => setForm({ ...form, groupName: event.target.value })} help={tr("إن تُرك فارغاً يُستخدم الاسم", "If left empty, the first name is used")} /> : null}
          </FormSection>
          <FormSection step={3} title={tr("الصلاحيات", "Permissions")}>
            <PermissionPicker slugs={teacherPermissions} selected={selected} onChange={setSelected} />
          </FormSection>
        </div>
      </Dialog>
    </Screen>
  )
}

/* ---------------- Classrooms ---------------- */

function Step({ n, done, title, hint, children }: { n: number; done: boolean; title: string; hint: string; children?: ReactNode }) {
  return (
    <div className={done ? "flow-step done" : "flow-step"}>
      <span className="flow-n" aria-hidden="true">{done ? <IconCheck size={18} /> : n}</span>
      <div className="flow-body"><strong>{title}</strong><small>{hint}</small>{children}</div>
    </div>
  )
}

function Classrooms() {
  const { tr } = useI18n()
  const toast = useToast()
  const [hours, setHours] = useState<number | null>(null)
  const [rooms, setRooms] = useState<Row[] | null>(null)
  const [code, setCode] = useState("")
  const [title, setTitle] = useState("")
  const [openNew, setOpenNew] = useState(false)
  const [codesFor, setCodesFor] = useState<Row | null>(null)
  const [count, setCount] = useState("10")
  const [made, setMade] = useState<string[]>([])
  const redeem = useAction()
  const open = useAction()
  const gen = useAction()
  const loadHours = () => api<{ hourHours: number }>("/api/teacher/home").then((value) => setHours(value.hourHours)).catch(() => setHours(0))
  const loadRooms = () => api<Row[] | { items: Row[] }>("/api/teacher/classrooms").then((data) => setRooms(list(data))).catch(() => setRooms([]))
  useEffect(() => { loadHours(); loadRooms() }, [])
  const hasHours = (hours ?? 0) > 0
  const hasRooms = (rooms?.length ?? 0) > 0
  return (
    <Screen lede={tr("ثلاث خطوات: فعّل ساعاتك، افتح قاعة، ثم وزّع أكواد الدخول على طلابك.", "Three steps: activate your hours, open a room, then hand out access codes to your students.")}
      actions={<Button variant="primary" icon={IconPlus} onClick={() => setOpenNew(true)}>{tr("قاعة جديدة", "New classroom")}</Button>}>
      <Card className="flow">
        <Step n={1} done={hasHours} title={tr("فعّل باقة الساعات", "Activate your hour package")} hint={hasHours ? tr("رصيدك جاهز للحصص.", "Your balance is ready for classes.") : tr("الإدارة تعطيك كود باقة. الصقه هنا لتشحن ساعاتك.", "The administration gives you a package code. Paste it here to add hours.")}>
          <div className="flow-balance"><IconClockHour4 size={18} aria-hidden="true" /><b className="num">{hours ?? "…"}</b> {tr("ساعة متبقية", "hours left")}</div>
          <form className="flow-inline" onSubmit={async (event) => {
            event.preventDefault()
            if (!code.trim()) { toast.error(tr("الصق كود الباقة أولاً", "Paste the package code first")); return }
            if (await redeem.run(() => api("/api/teacher/hour-packages/redeem", { method: "POST", body: JSON.stringify({ code }) }), tr("تم تفعيل باقة الساعات", "Hour package activated"))) { setCode(""); loadHours(); celebrate(event.currentTarget) }
          }}>
            <TextField className="ctl-code" label={tr("كود باقة الساعات", "Hour package code")} icon={IconTicket} value={code} onChange={(event) => setCode(event.target.value)} dir="ltr" placeholder="0000 0000 0000 0000" />
            <Button variant="sky" type="submit" busy={redeem.busy}>{tr("تفعيل", "Activate")}</Button>
          </form>
        </Step>
        <Step n={2} done={hasRooms} title={tr("افتح قاعة", "Open a classroom")} hint={hasRooms ? tr("قاعاتك أدناه. لكل قاعة طلابها وحصصها.", "Your rooms are below. Each has its own students and classes.") : tr("القاعة هي المكان الذي تجدول فيه حصصك وتجمع طلابك.", "A room is where you schedule classes and gather students.")} />
        <Step n={3} done={false} title={tr("وزّع أكواد الطلاب", "Hand out student codes")} hint={tr("من بطاقة القاعة اضغط «أكواد الطلاب». الطالب يفعّل الكود بالتطبيق فيدخل القاعة.", "On a room card press “Student codes”. The student redeems it in the app to join.")} />
      </Card>

      {rooms === null ? <div className="tiles"><Card pad><Skeleton lines={3} block /></Card></div> : rooms.length === 0 ? (
        <Card><EmptyState scene="books" title={tr("لا توجد قاعات بعد", "No classrooms yet")} hint={tr("افتح أول قاعة ثم جدول فيها حصتك.", "Open your first room, then schedule a class in it.")} action={<Button variant="primary" icon={IconPlus} onClick={() => setOpenNew(true)}>{tr("قاعة جديدة", "New classroom")}</Button>} /></Card>
      ) : (
        <div className="tiles">
          {rooms.map((room) => (
            <Card key={room.id} className="room-card">
              <CardHead title={room.title || "—"} icon={IconChalkboard} tone="purple" sub={String(room.status ?? "")} />
              <div className="card-foot">
                <Button variant="primary" size="sm" icon={IconTicket} onClick={() => { setCodesFor(room); setMade([]) }}>{tr("أكواد الطلاب", "Student codes")}</Button>
                <ButtonLink to="/sessions" variant="ghost" size="sm" icon={IconCalendarPlus}>{tr("جدولة حصة", "Schedule class")}</ButtonLink>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={openNew} onClose={() => setOpenNew(false)} title={tr("قاعة جديدة", "New classroom")} sub={tr("أعطها اسماً يعرفه طلابك", "Give it a name your students recognise")} icon={IconChalkboard} tone="purple" busy={open.busy}
        onSubmit={async (event) => {
          event.preventDefault()
          if (!title.trim()) { toast.error(tr("اكتب اسم القاعة", "Write the room name")); return }
          if (await open.run(() => api("/api/teacher/classrooms", { method: "POST", body: JSON.stringify({ title }) }), tr("فُتحت القاعة", "Classroom opened"))) { setTitle(""); setOpenNew(false); loadRooms(); celebrate() }
        }}
        footer={<><Button variant="ghost" onClick={() => setOpenNew(false)} disabled={open.busy}>{tr("إلغاء", "Cancel")}</Button><Button variant="primary" type="submit" busy={open.busy}>{tr("فتح القاعة", "Open room")}</Button></>}>
        <div className="form">
          {hasHours ? null : <Alert tone="wait">{tr("تحتاج باقة ساعات فعّالة لفتح قاعة. فعّلها من الخطوة الأولى.", "You need an active hour package to open a room. Activate it in step one.")}</Alert>}
          <TextField label={tr("اسم القاعة", "Room name")} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={tr("مثال: الفيزياء للسادس العلمي", "e.g. Physics, grade 12")} />
        </div>
      </Dialog>

      <Dialog open={codesFor !== null} onClose={() => setCodesFor(null)} title={tr("أكواد دخول الطلاب", "Student access codes")} sub={codesFor?.title ?? ""} icon={IconTicket} tone="yellow" busy={gen.busy}
        onSubmit={async (event) => {
          event.preventDefault()
          if (!codesFor) return
          await gen.run(async () => {
            const result = await api<{ codes: { code: string }[] }>(`/api/teacher/codes?classroomId=${codesFor.id}`, { method: "POST", body: JSON.stringify({ count: Number(count) }) })
            setMade(result.codes.map((row) => row.code))
          }, tr("تم توليد الأكواد", "Codes generated"))
        }}
        footer={<><Button variant="ghost" onClick={() => setCodesFor(null)} disabled={gen.busy}>{tr("إغلاق", "Close")}</Button><Button variant="primary" type="submit" busy={gen.busy}>{tr("توليد", "Generate")}</Button></>}>
        <div className="form">
          <Alert tone="info">{tr("كل كود لطالب واحد. يفعّله بالتطبيق فيدخل القاعة وكل حصصها.", "One code per student. They redeem it in the app and get the room and all its classes.")}</Alert>
          <TextField type="number" min={1} max={100} label={tr("كم كوداً؟", "How many codes?")} help={tr("الحد 100 في المرة", "Up to 100 at a time")} value={count} onChange={(event) => setCount(event.target.value)} />
          {made.length ? (
            <div className="stack">
              <div className="code-list mono" dir="ltr">{made.map((item) => <span key={item}>{item}</span>)}</div>
              <Button variant="ghost" size="sm" onClick={() => { navigator.clipboard?.writeText(made.join(String.fromCharCode(10))); toast.success(tr("نُسخت الأكواد", "Codes copied")) }}>{tr("نسخ الكل", "Copy all")}</Button>
            </div>
          ) : null}
        </div>
      </Dialog>
    </Screen>
  )
}

/* ---------------- Sessions ---------------- */

function SessionDate({ value }: { value: string }) {
  const { locale } = useI18n()
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return <span className="date-block"><strong>—</strong></span>
  return <span className="date-block tone-coral"><small>{date.toLocaleDateString(locale, { month: "short" })}</small><strong className="num">{date.toLocaleDateString(locale, { day: "numeric" })}</strong></span>
}

function Sessions() {
  const { tr, locale } = useI18n()
  const [classrooms, setClassrooms] = useState<Row[]>([])
  const [classroomId, setClassroomId] = useState("")
  const [startsAt, setStartsAt] = useState("")
  const [duration, setDuration] = useState(60)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState("")
  const [cancelling, setCancelling] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  async function load() { setRows(await api("/api/teacher/sessions")) }
  useEffect(() => { load().catch(() => setRows([])) }, [])
  useEffect(() => { api<Row[] | { items: Row[] }>("/api/teacher/classrooms").then((data) => setClassrooms(list(data))).catch(() => setClassrooms([])) }, [])
  return (
    <Screen lede={tr("الجدولة تخصم المدة كاملة، والإلغاء لا يعيد الرصيد.", "Scheduling deducts the full duration. Cancelling does not refund it.")}>
      <div className="with-aside">
        <Card>
          <CardHead title={tr("حصصك", "Your classes")} icon={IconVideo} tone="coral" sub={rows ? `${rows.length}` : undefined} />
          {rows === null ? <div className="card-body"><Skeleton lines={4} /></div> : rows.length === 0 ? <EmptyState scene="calendar" title={tr("لا توجد جلسات بعد", "No sessions yet")} hint={tr("جدول أول حصة من النموذج.", "Schedule your first class from the form.")} /> : (
            <div className="list">
              {rows.map((row) => (
                <div key={row.id} className="list-item">
                  <SessionDate value={row.startsAt} />
                  <div className="li-main">
                    <strong className="num">{formatDate(row.startsAt, locale, true)}</strong>
                    <small><IconClockHour4 size={13} style={{ display: "inline", verticalAlign: "-2px" }} /> <span className="num">{row.durationMinutes}</span> {tr("دقيقة", "min")}</small>
                  </div>
                  <StatusBadge value={row.status} />
                  <div className="li-actions">
                    {/cancel/i.test(String(row.status)) ? null : <>
                      <ButtonLink to={`/meetings/${row.id}`} variant="primary" size="sm" icon={IconVideo}>{tr("دخول الحصة", "Enter meeting")}</ButtonLink>
                      <ActionMenu actions={[{ label: tr("إلغاء بلا استرجاع", "Cancel, no refund"), icon: IconX, danger: true, onSelect: () => setCancelling(row) }]} />
                    </>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
        <aside>
          <Card as="form" onSubmit={async (event) => {
            const target = event.currentTarget
            setError("")
            setBusy(true)
            try {
              await api("/api/teacher/sessions", { method: "POST", body: JSON.stringify({ classroomId, startsAt: new Date(startsAt).toISOString(), durationMinutes: duration }) })
              await load()
              toast.success(tr("جُدولت الحصة", "Class scheduled"))
              celebrate(target)
            } catch (reason) { setError(reason instanceof Error ? reason.message : "") } finally { setBusy(false) }
          }}>
            <CardHead title={tr("جدولة حصة", "Schedule a class")} icon={IconCalendarPlus} tone="green" />
            <div className="card-body form">
              <Select label={tr("القاعة", "Classroom")} value={classroomId} onChange={setClassroomId} options={[{ value: "", label: "—" }, ...classrooms.map((row) => ({ value: row.id, label: row.title || row.id }))]} />
              <DateTimeField label={tr("البداية", "Starts")} value={startsAt} onChange={setStartsAt} required />
              <Segmented block label={tr("المدة بالدقائق", "Duration in minutes")} value={String(duration)} onChange={(value) => setDuration(Number(value))} options={[30, 45, 60, 90, 120].map((minutes) => ({ value: String(minutes), label: String(minutes) }))} />
              <Alert tone="wait">{tr("تُخصم المدة كاملة عند الجدولة.", "The full duration is deducted when you schedule.")}</Alert>
              {error ? <Alert tone="bad">{error}</Alert> : null}
            </div>
            <div className="card-foot"><Button variant="primary" type="submit" block busy={busy}>{tr("جدولة وخصم المدة كاملة", "Schedule and deduct the full duration")}</Button></div>
          </Card>
        </aside>
      </div>
      <ConfirmDialog open={cancelling !== null} onClose={() => setCancelling(null)} title={tr("إلغاء الحصة", "Cancel class")} body={tr("الإلغاء لا يعيد الدقائق المخصومة.", "Cancelling does not refund the deducted minutes.")} confirmLabel={tr("إلغاء بلا استرجاع", "Cancel, no refund")}
        onConfirm={async () => {
          if (!cancelling) return
          try { await api(`/api/teacher/sessions/${cancelling.id}/cancel`, { method: "POST" }); await load(); setCancelling(null); toast.success(tr("أُلغيت الحصة", "Class cancelled")) }
          catch (reason) { toast.error(reason instanceof Error ? reason.message : "") }
        }} />
    </Screen>
  )
}

function MeetingRoom() {
  const { id = "" } = useParams()
  return <Meeting sessionId={id} role="teacher" />
}

/* ---------------- Plans ---------------- */

function Plans({ me }: { me: SessionUser }) {
  const { tr, locale } = useI18n()
  const [plans, setPlans] = useState<Row[] | null>(null)
  const [url, setUrl] = useState("")
  const [paying, setPaying] = useState("")
  const online = usePaymentsOnline()
  const toast = useToast()
  useEffect(() => { api<Row[]>("/api/teacher/plans").then(setPlans).catch(() => setPlans([])) }, [])
  const tones = ["green", "sky", "purple", "yellow"]
  return (
    <Screen lede={tr("باقات الأكواد السنوية. الدفع يتم عبر البوابة.", "Yearly code plans. Payment happens through the gateway.")}>
      {online ? null : <PaymentsPaused />}
      {url ? <Alert tone="info" title={tr("رابط الدفع جاهز", "Payment link ready")}><a href={url} className="link" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>{tr("افتح صفحة الدفع", "Open the payment page")}<IconExternalLink size={14} /></a> <span dir="ltr" style={{ display: "block", marginTop: 4, opacity: 0.8 }}>{url}</span></Alert> : null}
      {plans === null ? <CardSkeleton count={3} /> : plans.length === 0 ? <Card><EmptyState scene="ticket" title={tr("لا توجد باقات متاحة", "No plans available")} /></Card> : (
        <div className="tiles">
          {plans.map((plan, index) => (
            <Card key={plan.id} className={`price-card tone-${tones[index % tones.length]}`} interactive>
              <span className="stat-ico" style={{ display: "grid", placeItems: "center", width: 46, height: 46, borderRadius: 14, background: "var(--tile-bg)", color: "var(--tile-fg)" }}><IconPackage size={24} /></span>
              <h3 style={{ fontSize: "var(--fs-xl)" }}>{plan.title}</h3>
              <div className="price">{Number(plan.priceYearly).toLocaleString(locale)} <small>IQD / {tr("سنة", "year")}</small></div>
              <ul><li><IconCheck size={16} /><span><span className="num">{plan.codesCount}</span> {tr("كود تفعيل", "activation codes")}</span></li></ul>
              <Button variant="primary" block disabled={!online} busy={paying === plan.id} onClick={async () => {
                setPaying(plan.id)
                try {
                  const result = await api<{ paymentUrl: string }>("/api/teacher/subscriptions", { method: "POST", body: JSON.stringify({ userId: me.ownerId, planId: plan.id }) })
                  setUrl(result.paymentUrl)
                } catch (reason) { toast.error(reason instanceof Error ? reason.message : "") } finally { setPaying("") }
              }}>{tr("الدفع عبر البوابة", "Pay through the gateway")}</Button>
            </Card>
          ))}
        </div>
      )}
      <Resource path="/api/teacher/subscriptions" title={tr("اشتراكاتي", "My subscriptions")} heading={tr("اشتراكاتي", "My subscriptions")} columns={[
        { key: "status", label: tr("الحالة", "Status") },
        { key: "codesIssued", label: tr("المصدر", "Issued"), render: (row) => typeof row.codesIssued === "number" && typeof row.planCodesCount === "number" ? <Meter used={row.codesIssued} limit={row.planCodesCount} /> : <span className="num">{String(row.codesIssued ?? "—")}</span> },
        { key: "planCodesCount", label: tr("الحد", "Allowance"), align: "end" },
        { key: "endsAt", label: tr("النهاية", "Ends") },
      ]} />
    </Screen>
  )
}

/* ---------------- Chat ---------------- */

function Chat() {
  const { tr, locale } = useI18n()
  const [rows, setRows] = useState<Row[] | null>(null)
  useEffect(() => { api<Row[]>("/api/teacher/sessions").then(setRows).catch(() => setRows([])) }, [])
  return (
    <Screen title={tr("غرف المحادثة", "Chat rooms")} lede={tr("كل غرفة مربوطة بالجلسة وبيئة التشغيل. بناء التطوير لا يكتب في غرف الإنتاج.", "Each room is bound to its session and environment. A development build does not write into production rooms.")}>
      <Card>
        {rows === null ? <div className="card-body"><Skeleton lines={4} /></div> : rows.length === 0 ? <EmptyState scene="live" title={tr("لا توجد غرف بعد", "No rooms yet")} hint={tr("كل حصة مجدولة تفتح غرفة محادثة.", "Every scheduled class opens a chat room.")} /> : (
          <div className="list">
            {rows.map((row) => (
              <Link key={row.id} className="list-item" to={`/meetings/${row.id}`}>
                <span className="index-badge tone-sky"><IconMessages size={17} /></span>
                <div className="li-main"><strong className="num">{row.startsAt ? formatDate(row.startsAt, locale, true) : row.id}</strong>{row.durationMinutes ? <small><span className="num">{row.durationMinutes}</span> {tr("دقيقة", "min")}</small> : null}</div>
                <StatusBadge value={row.status} />
                <IconArrowRight size={18} className="flip-rtl" color="var(--ink-400)" />
              </Link>
            ))}
          </div>
        )}
      </Card>
    </Screen>
  )
}

/* ---------------- Profile ---------------- */

function Profile({ me }: { me: SessionUser }) {
  const { tr } = useI18n()
  const [form, setForm] = useState({ firstName: "", lastName: "", address: "", description: "" })
  const [loaded, setLoaded] = useState(false)
  const { busy, run } = useAction()
  useEffect(() => { api<typeof form>("/api/teacher/profile").then((user) => { setForm({ firstName: user.firstName ?? "", lastName: user.lastName ?? "", address: user.address ?? "", description: user.description ?? "" }); setLoaded(true) }).catch(() => setLoaded(true)) }, [])
  return (
    <Screen lede={tr("بياناتك كما يراها الطلاب.", "Your details as students see them.")}>
      <div className="with-aside">
        <Card as="form" onSubmit={async (event) => {
          const target = event.currentTarget
          if (await run(() => api("/api/teacher/profile", { method: "PUT", body: JSON.stringify(form) }), tr("تم الحفظ", "Saved"))) celebrate(target)
        }}>
          <CardHead title={tr("البيانات الشخصية", "Personal details")} />
          <div className="card-body">
            {!loaded ? <Skeleton lines={4} /> : (
              <div className="form">
                <Fields two>
                  <TextField label={tr("الاسم", "First")} value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} />
                  <TextField label={tr("اللقب", "Last")} value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} />
                </Fields>
                <TextField label={tr("العنوان", "Address")} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
                <TextArea label={tr("الوصف", "Description")} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
              </div>
            )}
          </div>
          <div className="card-foot"><span className="spacer" /><Button variant="primary" type="submit" icon={IconDeviceFloppy} busy={busy}>{tr("حفظ", "Save")}</Button></div>
        </Card>
        <aside>
          <Card pad>
            <div style={{ display: "grid", justifyItems: "center", gap: 10, textAlign: "center" }}>
              <Avatar name={[form.firstName, form.lastName].join(" ").trim() || me.name} size="xl" tone="green" />
              <h2 style={{ fontSize: "var(--fs-xl)" }}>{[form.firstName, form.lastName].join(" ").trim() || me.name}</h2>
              <span dir="ltr" className="text-3">{me.phone}</span>
              {me.approved === undefined || me.approved === null ? null : <Badge tone={me.approved ? "ok" : "wait"}>{me.approved ? tr("معتمد", "Approved") : tr("بانتظار الاعتماد", "Awaiting approval")}</Badge>}
              <p className="text-3" style={{ display: "flex", alignItems: "center", gap: 6 }}><IconLock size={14} />{tr("الهاتف لا يُعدّل من هنا", "The phone number is not edited here")}</p>
            </div>
          </Card>
        </aside>
      </div>
    </Screen>
  )
}
