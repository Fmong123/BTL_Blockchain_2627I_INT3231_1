"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import Image from "next/image";
import { Notice } from "~~/components/copyright/Notice";
import { WorkHash } from "~~/components/works/WorkHash";
import { hashFile } from "~~/utils/hashFile";
import {
  SelectedWorkFile,
  VIDEO_UNAVAILABLE,
  WORK_FILE_ACCEPT,
  WORK_TYPE_LABELS,
  WorkType,
  formatFileSize,
  validateWorkFile,
} from "~~/utils/workFiles";

type WorkFilePickerProps = {
  value?: SelectedWorkFile;
  disabled?: boolean;
  allowVideo?: boolean;
  onChange: (selection: SelectedWorkFile | undefined) => void;
  onBusyChange: (busy: boolean) => void;
};

export function WorkFilePicker({ value, disabled, allowVideo = true, onChange, onBusyChange }: WorkFilePickerProps) {
  const inputId = useId();
  const helpId = useId();
  const [isHashing, setIsHashing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    setPreviewError(false);
    if (!value) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(value.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    onChange(undefined);
    setError("");
    if (!file) {
      setIsHashing(false);
      onBusyChange(false);
      return;
    }
    try {
      const workType = validateWorkFile(file);
      if (workType === WorkType.Video && !allowVideo) throw new Error(VIDEO_UNAVAILABLE);
      setProgress(0);
      setIsHashing(true);
      onBusyChange(true);
      const fileHash = await hashFile(file, { signal: current.signal, onProgress: setProgress });
      if (!current.signal.aborted) onChange({ file, fileHash, workType });
    } catch (err) {
      if (!current.signal.aborted) {
        input.value = "";
        setError(err instanceof Error ? err.message : "Không đọc được file. Hãy chọn lại.");
      }
    } finally {
      if (!current.signal.aborted) {
        setIsHashing(false);
        onBusyChange(false);
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="bqs-file-zone">
        <label className="label font-semibold text-base-content" htmlFor={inputId}>
          Chọn file tác phẩm
        </label>
        <input
          id={inputId}
          type="file"
          accept={allowVideo ? WORK_FILE_ACCEPT + ",.mp4" : WORK_FILE_ACCEPT}
          className="file-input file-input-bordered w-full"
          onChange={handleFileChange}
          disabled={disabled || isHashing}
          aria-describedby={helpId}
          aria-invalid={Boolean(error)}
        />
        <p id={helpId} className="mt-2 text-sm text-base-content/70">
          JPG, PNG, WebP, PDF: tối đa 20 MB · MP3, WAV: tối đa 100 MB
          {allowVideo && " · MP4: tối đa 500 MB"}. File được xử lý trên thiết bị của bạn.
        </p>
      </div>
      {isHashing && (
        <p role="status" className="flex items-center gap-2">
          <span className="loading loading-spinner loading-sm" aria-hidden="true" />
          Đang đọc file và tính SHA-256… {progress}%
        </p>
      )}
      {error && (
        <Notice tone="error" role="alert" title="Không đọc được tệp">
          {error}
        </Notice>
      )}
      {value && (
        <div className="rounded-box border border-base-300 bg-base-200/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-outline">{WORK_TYPE_LABELS[value.workType]}</span>
            <span className="text-sm">{formatFileSize(value.file.size)}</span>
          </div>
          <p className="m-0 break-words font-medium">{value.file.name}</p>
          {previewUrl && value.workType === WorkType.Image && !previewError && (
            <Image
              src={previewUrl}
              alt={`Xem trước ${value.file.name}`}
              width={640}
              height={360}
              unoptimized
              className="max-h-64 w-full rounded-lg object-contain"
              onError={() => setPreviewError(true)}
            />
          )}
          {previewUrl && value.workType === WorkType.Audio && (
            <audio
              controls
              preload="metadata"
              src={previewUrl}
              className="w-full"
              aria-label={`Nghe thử ${value.file.name}`}
              onError={() => setPreviewError(true)}
            />
          )}
          {previewUrl && value.workType === WorkType.Document && (
            <a href={previewUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
              Mở xem PDF
            </a>
          )}
          {previewUrl && value.workType === WorkType.Video && !previewError && (
            <video
              controls
              preload="metadata"
              src={previewUrl}
              className="max-h-72 w-full rounded-lg bg-black"
              aria-label={`Xem trước ${value.file.name}`}
              onError={() => setPreviewError(true)}
            />
          )}
          {previewError && (
            <Notice tone="warning" title="Chưa xem trước được tệp">
              Không xem trước được file này. Bạn vẫn có thể ghi nhận hoặc xác minh hash của file.
            </Notice>
          )}
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-base-content/60">SHA-256</span>
            <WorkHash key={value.fileHash} fileHash={value.fileHash} />
          </div>
        </div>
      )}
    </div>
  );
}
