import { useEffect, useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { getReadme } from '../api/client';
import { MarkdownContent } from './MarkdownContent';

export function ReadmeView() {
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getReadme()
      .then((md) => {
        if (active) setContent(md);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'No se pudo cargar README.md');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto max-w-5xl">
      <section className="overflow-hidden rounded-lg border border-ed-border bg-ed-surface">
        <div className="border-b border-ed-border bg-gradient-to-r from-ed-blueDark/25 via-ed-surface to-ed-surface px-6 py-5">
          <h1 className="flex items-center gap-2.5 font-heading text-[26px] font-extrabold tracking-tight text-white">
            <FileText className="h-6 w-6 text-ed-cyan" />
            README del proyecto
          </h1>
          <p className="mt-1.5 text-[15px] text-ed-muted">
            Arquitectura, justificación técnica de cada patrón agéntico, stack y guía de despliegue.
          </p>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-ed-muted">
              <Loader2 className="h-5 w-5 animate-spin text-ed-blue" />
              Cargando README.md...
            </div>
          ) : error ? (
            <div className="rounded-md border border-ed-danger/50 bg-ed-danger/10 p-4 text-sm text-red-200">
              {error}
            </div>
          ) : (
            <div className="rounded-md border border-ed-border bg-ed-base/60 p-6">
              <MarkdownContent content={content} />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
