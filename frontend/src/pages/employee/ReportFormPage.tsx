import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { FileUpload, IMAGE_UPLOAD } from "../../components/ui/FileUpload";
import { Alert, ErrorState, PageLoader } from "../../components/ui/Feedback";
import { Field, Select, TextArea, TextInput } from "../../components/ui/Form";
import { PageHeader } from "../../components/ui/Layout";
import { useToast } from "../../components/ui/Toast";
import { AiSuggestedTag, PhotoAnalysisStatus, usePhotoSuggestions, type SuggestableField } from "../../features/ai/PhotoSuggestions";
import { SimilarFoundPanel } from "../../features/lost-check/SimilarFoundPanel";
import { useCategories, useLocations } from "../../hooks/queries";
import { api, ApiError, errorMessage, fileUrl, multipart } from "../../services/api";
import type { Report, ReportType } from "../../types";
import { todayISO } from "../../utils/format";

export const reportSchema = z.object({
  name: z.string().trim().min(2, "Item name is required (min 2 characters)").max(120),
  categoryId: z.string().min(1, "Select a category"),
  description: z.string().trim().min(10, "Describe the item in at least 10 characters").max(2000),
  brand: z.string().trim().max(80).optional(),
  color: z.string().trim().max(60).optional(),
  identifyingMarks: z.string().trim().max(500).optional(),
  locationId: z.string().min(1, "Select a location"),
  eventDate: z.string().min(1, "Pick a date").refine((d) => d <= todayISO(), "Date cannot be in the future"),
  approximateTime: z.string().optional(),
  additionalInfo: z.string().trim().max(1000).optional(),
});
type FormValues = z.infer<typeof reportSchema>;

/** Screens 8, 9, 15, 16 – Report Lost / Report Found / Edit Lost / Edit Found. */
export function ReportFormPage({ type: fixedType }: { type?: ReportType }) {
  const { id } = useParams();
  const editing = !!id;
  const existing = useQuery({ queryKey: ["report", id], queryFn: () => api<{ data: Report }>(`/reports/${id}`).then((r) => r.data), enabled: editing });
  if (editing && existing.isLoading) return <PageLoader />;
  if (editing && existing.isError) return <ErrorState message={errorMessage(existing.error)} onRetry={() => existing.refetch()} />;
  if (editing && existing.data && !existing.data.permissions?.canEdit) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeader title="Report can't be edited" back={{ to: `/items/${id}`, label: "Back to report" }} />
        <Alert kind="warning">Only your own <strong>open</strong> reports without an active claim can be edited.</Alert>
      </div>
    );
  }
  return <ReportForm type={existing.data?.type ?? fixedType ?? "LOST"} report={existing.data} />;
}

function ReportForm({ type, report }: { type: ReportType; report?: Report }) {
  const lost = type === "LOST";
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const categories = useCategories();
  const locations = useLocations();
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [error, setError] = useState("");
  const { register, handleSubmit, reset, getValues, setValue, watch, setError: setFieldError, formState: { errors, isSubmitting, isDirty, dirtyFields } } = useForm<FormValues>({ resolver: zodResolver(reportSchema) });

  // AI pre-fill (new reports only): fill name, category, description, color, brand and visible text from the first photo.
  const getField = useCallback((f: SuggestableField) => getValues(f), [getValues]);
  const setField = useCallback((f: SuggestableField, v: string) => setValue(f, v, { shouldDirty: true, shouldValidate: v !== "" }), [setValue]);
  const ai = usePhotoSuggestions({ enabled: !report, photo: files[0], get: getField, set: setField });
  const [categoryValue, descriptionValue] = watch(["categoryId", "description"]);
  // "Is it one of these?" – new lost reports only.
  const checkFound = lost && !report;
  const [dName, dLocation, dDate, dBrand, dColor, marksValue] = watch(["name", "locationId", "eventDate", "brand", "color", "identifyingMarks"]);
  const aiTag = (field: SuggestableField, current: string | undefined) => (ai.isSuggested(field, current) ? <AiSuggestedTag onUndo={() => ai.undo(field)} /> : undefined);

  useEffect(() => {
    if (report) {
      reset({
        name: report.name, categoryId: report.category.id, description: report.description, brand: report.brand ?? "", color: report.color ?? "",
        identifyingMarks: report.identifyingMarks ?? "", locationId: report.location.id, eventDate: report.eventDate, approximateTime: report.approximateTime ?? "", additionalInfo: report.additionalInfo ?? "",
      });
    } else reset({ eventDate: todayISO() } as FormValues);
  }, [report, reset]);

  const onSubmit = handleSubmit(async (v) => {
    setError("");
    const payload = { ...v, approximateTime: v.approximateTime || null, ...(report ? { removeImageIds: removed } : {}) };
    if (lost) delete (payload as Partial<FormValues>).additionalInfo;
    try {
      const path = report ? `/reports/${report.id}` : `/reports/${lost ? "lost" : "found"}`;
      const r = await api<{ data: Report }>(path, { method: report ? "PATCH" : "POST", form: multipart(payload, files) });
      await qc.invalidateQueries();
      toast.success(report ? "Report updated." : lost ? "Lost item reported. We'll notify you when a potential match is found." : "Found item reported. Thank you for helping a colleague!");
      navigate(`/items/${r.data.id}`, { state: { justCreated: !report } });
    } catch (e) {
      if (e instanceof ApiError && e.details) for (const [k, m] of Object.entries(e.details)) setFieldError(k as keyof FormValues, { message: m[0] });
      setError(errorMessage(e, "Could not save the report"));
    }
  });

  const title = report ? `Edit ${lost ? "Lost" : "Found"} Report` : lost ? "Report a Lost Item" : "Report a Found Item";
  const existingImages = (report?.images ?? []).filter((i) => !removed.includes(i.id)).map((i) => ({ id: i.id, url: fileUrl(i.id), name: i.originalName }));

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={title} subtitle={report ? `${report.ref} · changes to key details will refresh potential matches` : lost ? "Tell us about your lost item" : "Help someone get their belongings back"} back={report ? { to: `/items/${report.id}`, label: "Back to report" } : undefined} />
      {(categories.isError || locations.isError) && <Alert kind="error" className="mb-4">Could not load categories or locations. Refresh the page to try again.</Alert>}
      {error && <Alert kind="error" className="mb-4">{error}</Alert>}
      <form onSubmit={onSubmit} className="card-pad" noValidate>
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-5">
            <Field label="Photo" htmlFor="photo" hint={ai.available ? "Optional. Add a photo first and we'll fill in the details for you – you can change anything." : "Optional. A clear photo improves matching."}>
              <FileUpload files={files} onChange={setFiles} config={IMAGE_UPLOAD} existing={existingImages} onRemoveExisting={report ? (rid) => setRemoved((r) => [...r, rid]) : undefined} />
              <PhotoAnalysisStatus state={ai.state} filled={ai.filledLabels} onUndoAll={ai.undoAll} />
            </Field>
            <Field label="Item name" htmlFor="name" required error={errors.name?.message} aside={aiTag("name", dName)}>
              <TextInput id="name" placeholder={lost ? "e.g. Wireless Headphones" : "e.g. Water Bottle"} invalid={!!errors.name} {...register("name")} />
            </Field>
            <Field label="Category" htmlFor="categoryId" required error={errors.categoryId?.message}
              aside={aiTag("categoryId", categoryValue)}>
              <Select id="categoryId" invalid={!!errors.categoryId} {...register("categoryId")} defaultValue="">
                <option value="" disabled>Select category</option>
                {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Description" htmlFor="description" required error={errors.description?.message} hint="Size, material, contents – anything that helps identify it."
              aside={aiTag("description", descriptionValue)}>
              <TextArea id="description" placeholder="Add more details…" invalid={!!errors.description} {...register("description")} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand" htmlFor="brand" error={errors.brand?.message} aside={aiTag("brand", dBrand)}><TextInput id="brand" placeholder="e.g. Sony" {...register("brand")} /></Field>
              <Field label="Color" htmlFor="color" error={errors.color?.message} aside={aiTag("color", dColor)}><TextInput id="color" placeholder="e.g. Navy blue" {...register("color")} /></Field>
            </div>
          </div>
          <div className="space-y-5">
            {checkFound && <SimilarFoundPanel draft={{ name: dName, categoryId: categoryValue, locationId: dLocation, eventDate: dirtyFields.eventDate ? dDate : undefined /* today is only the default until they pick a date */, description: descriptionValue, brand: dBrand, color: dColor }} />}
            <Field label={lost ? "Last seen location" : "Found location"} htmlFor="locationId" required error={errors.locationId?.message}>
              <Select id="locationId" invalid={!!errors.locationId} {...register("locationId")} defaultValue="">
                <option value="" disabled>Select location</option>
                {locations.data?.map((l) => <option key={l.id} value={l.id}>{l.name}{l.building ? ` · ${l.building}` : ""}</option>)}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={lost ? "Date lost" : "Date found"} htmlFor="eventDate" required error={errors.eventDate?.message}>
                <TextInput id="eventDate" type="date" max={todayISO()} invalid={!!errors.eventDate} {...register("eventDate")} />
              </Field>
              <Field label="Approximate time" htmlFor="approximateTime" error={errors.approximateTime?.message}>
                <TextInput id="approximateTime" type="time" {...register("approximateTime")} />
              </Field>
            </div>
            <Field label="Identifying marks" htmlFor="identifyingMarks" error={errors.identifyingMarks?.message} aside={aiTag("identifyingMarks", marksValue)}
              hint={lost ? "Serial number, stickers, scratches, engravings. Helps verify ownership." : "Visible marks. These are hidden from other employees so real owners can prove ownership."}>
              <TextArea id="identifyingMarks" className="min-h-[80px]" placeholder="e.g. Serial number, color marks…" {...register("identifyingMarks")} />
            </Field>
            {!lost && (
              <Field label="Additional information" htmlFor="additionalInfo" error={errors.additionalInfo?.message} hint="e.g. where the item has been handed in (reception, security desk).">
                <TextArea id="additionalInfo" className="min-h-[80px]" placeholder="Any other details…" {...register("additionalInfo")} />
              </Field>
            )}
            <Alert kind="info">Matching suggestions are only leads – an administrator always verifies ownership before an item is handed over.</Alert>
          </div>
        </div>
        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
          <Link to={report ? `/items/${report.id}` : "/dashboard"} className="btn-secondary">Cancel</Link>
          <button className="btn-primary" disabled={isSubmitting || (!!report && !isDirty && files.length === 0 && removed.length === 0)}>
            {isSubmitting ? "Saving…" : report ? "Save changes" : "Submit Report"}
          </button>
        </div>
      </form>
    </div>
  );
}
