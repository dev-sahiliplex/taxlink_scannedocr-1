'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const POLL_MS = 2500;

type SupportedDocumentType = 'bank_statement' | 'credit_card';

export default function TestPage() {
  const [bankFile, setBankFile] = useState<File | null>(null);
  const [creditCardFile, setCreditCardFile] = useState<File | null>(null);
  const [loadingType, setLoadingType] = useState<SupportedDocumentType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [validation, setValidation] = useState<{ valid: boolean; errors?: string[] } | null>(null);

  const base = typeof window !== 'undefined' ? window.location.origin : '';
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function startProcess(documentType: SupportedDocumentType) {
    const activeFile = documentType === 'credit_card' ? creditCardFile : bankFile;
    if (!activeFile){
      setError('Select a scanned PDF first.');
      return;
    }

    setLoadingType(documentType);
    setError(null);
    setResult(null);
    setStatus(null);
    setValidation(null);

    try {
      const form = new FormData();
      form.append('file', activeFile);

      const registerResponse = await fetch(`${base}/api/documents/register`, {
        method: 'POST',
        body: form,
      });
      const registerData = await registerResponse.json();
      if (!registerResponse.ok) throw new Error(registerData.error || registerResponse.statusText);

      const jobResponse = await fetch(`${base}/api/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: registerData.documentId, documentType }),
      });
      const jobData = await jobResponse.json();
      if (!jobResponse.ok) throw new Error(jobData.error || jobResponse.statusText);

      setJobId(jobData.jobId);
      setStatus('queued');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoadingType(null);
    }
  }

  async function pollStatus() {
    if (!jobId || !base) return;

    const statusResponse = await fetch(`${base}/api/jobs/${jobId}`);
    const statusData = await statusResponse.json();
    if (!statusResponse.ok) return;

    setStatus(statusData.status);

    if (statusData.status === 'failed') {
      setError(statusData.errorMessage || 'Job failed');
      setLoadingType(null);
      stopPolling();
      return;
    }

    if (statusData.status === 'success') {
      stopPolling();
      const resultResponse = await fetch(`${base}/api/jobs/${jobId}/result`);
      const resultData = await resultResponse.json();
      if (resultResponse.ok) setResult(resultData);
      setLoadingType(null);
    }
  }

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  useEffect(() => {
    if (!jobId || status === 'success' || status === 'failed') return;
    pollStatus().catch(() => {});
    pollRef.current = setInterval(() => {
      pollStatus().catch(() => {});
    }, POLL_MS);
    return stopPolling;
  }, [jobId, status]);

  async function validate() {
    if (!jobId) return;
    setValidation(null);
    try {
      const response = await fetch(`${base}/api/jobs/${jobId}/validate`);
      const data = await response.json();
      setValidation({ valid: Boolean(data.valid), errors: data.errors });
    } catch (err) {
      setValidation({ valid: false, errors: [err instanceof Error ? err.message : 'Validation failed'] });
    }
  }

  const isLoading = loadingType !== null;

  return (
    <main style={{ fontFamily: 'system-ui, -apple-system, sans-serif', minHeight: '100vh', background: '#fafafa', padding: '2rem' }}>
      <div style={{ maxWidth: '960px', margin: '0 auto' }}>
        <Link href="/" style={{ color: '#111', fontWeight: 700, textDecoration: 'none' }}>
          Back to Home
        </Link>

        <h1 style={{ fontSize: '2.25rem', margin: '2rem 0 0.5rem', color: '#111' }}>
          TaxLink ScannedOCR Test
        </h1>
        <p style={{ color: '#555', margin: '0 0 2rem' }}>
          Upload scanned or image-based PDFs for bank and credit card statements.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
          <UploadCard
            title="Bank Statement"
            file={bankFile}
            inputId="bank-upload"
            loading={loadingType === 'bank_statement'}
            disabled={isLoading}
            onChange={setBankFile}
            onProcess={() => startProcess('bank_statement')}
          />
          <UploadCard
            title="Credit Card Statement"
            file={creditCardFile}
            inputId="credit-card-upload"
            loading={loadingType === 'credit_card'}
            disabled={isLoading}
            onChange={setCreditCardFile}
            onProcess={() => startProcess('credit_card')}
          />
        </div>

        {error ? (
          <pre style={{ whiteSpace: 'pre-wrap', background: '#fff1f2', color: '#9f1239', padding: '1rem', borderRadius: 8 }}>
            {error}
          </pre>
        ) : null}

        {status ? (
          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '1rem', marginBottom: '1rem' }}>
            <strong>Status:</strong> {status}
            {jobId ? <span style={{ marginLeft: '1rem', color: '#666' }}>Job: {jobId}</span> : null}
          </div>
        ) : null}

        {result ? (
          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '1rem' }}>
            <button type="button" onClick={validate} style={{ padding: '0.6rem 1rem', border: 0, borderRadius: 6, background: '#111', color: '#fff', fontWeight: 700 }}>
              Validate Schema
            </button>
            {validation ? (
              <span style={{ marginLeft: '1rem', color: validation.valid ? '#047857' : '#b91c1c' }}>
                {validation.valid ? 'Valid schema' : validation.errors?.join(', ') || 'Invalid schema'}
              </span>
            ) : null}
            <pre style={{ marginTop: '1rem', overflow: 'auto', background: '#f8fafc', padding: '1rem', borderRadius: 8 }}>
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        ) : null}
      </div>
    </main>
  );
}

function UploadCard({
  title,
  file,
  inputId,
  loading,
  disabled,
  onChange,
  onProcess,
}: {
  title: string;
  file: File | null;
  inputId: string;
  loading: boolean;
  disabled: boolean;
  onChange: (file: File | null) => void;
  onProcess: () => void;
}) {
  return (
    <section style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '1.25rem' }}>
      <h2 style={{ margin: '0 0 1rem', fontSize: '1.1rem' }}>{title}</h2>
      <input
        id={inputId}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        style={{ display: 'none' }}
      />
      <label htmlFor={inputId} style={{ display: 'block', border: '1px solid #111', borderRadius: 6, padding: '0.75rem', cursor: 'pointer', textAlign: 'center', fontWeight: 700 }}>
        Choose PDF
      </label>
      <p style={{ minHeight: '1.5rem', color: '#666', wordBreak: 'break-word' }}>
        {file ? file.name : 'No file chosen'}
      </p>
      <button
        type="button"
        disabled={disabled || !file}
        onClick={onProcess}
        style={{ width: '100%', padding: '0.75rem', border: 0, borderRadius: 6, background: disabled || !file ? '#cbd5e1' : '#111', color: '#fff', fontWeight: 700, cursor: disabled || !file ? 'not-allowed' : 'pointer' }}
      >
        {loading ? 'Processing...' : 'Process'}
      </button>
    </section>
  );
}
