import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ 
      fontFamily: 'system-ui, -apple-system, sans-serif',
      minHeight: '100vh',
      background: '#fafafa',
      padding: '3rem 2rem'
    }}>
      <div style={{ maxWidth: '900px', margin: '0 auto' }}>
        {/* Title */}
        <h1 style={{ 
          fontSize: '2.5rem', 
          fontWeight: 700,
          textAlign: 'center',
          margin: '0 0 1rem',
          color: '#1a1a1a'
        }}>
          TaxLink ScannedOCR
        </h1>
        
        <p style={{
          textAlign: 'center',
          fontSize: '1.1rem',
          color: '#666',
          margin: '0 0 3rem',
          lineHeight: '1.6'
        }}>
          Scanned and image-based bank and credit card statement extraction. All processing is local; no data leaves this machine.
        </p>

        {/* Test Button */}
        <div style={{ textAlign: 'center', marginBottom: '4rem' }}>
          <Link
            href="/test"
            style={{
              display: 'inline-block',
              padding: '1rem 2.5rem',
              background: '#000',
              color: '#fff',
              borderRadius: '12px',
              textDecoration: 'none',
              fontWeight: 600,
              fontSize: '1.1rem',
              transition: 'all 0.2s'
            }}
          >
            Test APIs →
          </Link>
        </div>

        {/* API Documentation */}
        <div style={{
          background: '#fff',
          borderRadius: '16px',
          padding: '2rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
        }}>
          <h2 style={{ 
            fontSize: '1.5rem', 
            fontWeight: 600,
            margin: '0 0 1.5rem',
            color: '#1a1a1a'
          }}>
            API Endpoints
          </h2>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ 
              padding: '1rem',
              background: '#fafafa',
              borderRadius: '8px',
              borderLeft: '4px solid #000'
            }}>
              <code style={{ 
                fontWeight: 600,
                fontSize: '0.95rem',
                color: '#000'
              }}>
                POST /api/documents/register
              </code>
              <p style={{ 
                margin: '0.5rem 0 0',
                color: '#666',
                fontSize: '0.95rem'
              }}>
                Register a document (multipart file or JSON with filePath)
              </p>
            </div>

            <div style={{ 
              padding: '1rem',
              background: '#fafafa',
              borderRadius: '8px',
              borderLeft: '4px solid #000'
            }}>
              <code style={{ 
                fontWeight: 600,
                fontSize: '0.95rem',
                color: '#000'
              }}>
                POST /api/jobs
              </code>
              <p style={{ 
                margin: '0.5rem 0 0',
                color: '#666',
                fontSize: '0.95rem'
              }}>
                Start OCR processing (body: <code>{'{"documentId":"...","documentType":"bank_statement"}'}</code>)
              </p>
            </div>

            <div style={{ 
              padding: '1rem',
              background: '#fafafa',
              borderRadius: '8px',
              borderLeft: '4px solid #000'
            }}>
              <code style={{ 
                fontWeight: 600,
                fontSize: '0.95rem',
                color: '#000'
              }}>
                GET /api/jobs/[jobId]
              </code>
              <p style={{ 
                margin: '0.5rem 0 0',
                color: '#666',
                fontSize: '0.95rem'
              }}>
                Job status
              </p>
            </div>

            <div style={{ 
              padding: '1rem',
              background: '#fafafa',
              borderRadius: '8px',
              borderLeft: '4px solid #000'
            }}>
              <code style={{ 
                fontWeight: 600,
                fontSize: '0.95rem',
                color: '#000'
              }}>
                GET /api/jobs/[jobId]/result
              </code>
              <p style={{ 
                margin: '0.5rem 0 0',
                color: '#666',
                fontSize: '0.95rem'
              }}>
                Extraction result JSON
              </p>
            </div>

            <div style={{ 
              padding: '1rem',
              background: '#fafafa',
              borderRadius: '8px',
              borderLeft: '4px solid #000'
            }}>
              <code style={{ 
                fontWeight: 600,
                fontSize: '0.95rem',
                color: '#000'
              }}>
                GET /api/artifacts/[jobId]
              </code>
              <p style={{ 
                margin: '0.5rem 0 0',
                color: '#666',
                fontSize: '0.95rem'
              }}>
                List debug artifacts (if enabled)
              </p>
            </div>
          </div>

          <div style={{
            marginTop: '2rem',
            padding: '1rem',
            background: '#f0f9ff',
            borderRadius: '8px',
            borderLeft: '4px solid #0284c7'
          }}>
            <p style={{ 
              margin: 0,
              color: '#0c4a6e',
              fontSize: '0.95rem',
              lineHeight: '1.6'
            }}>
              Configure storage in <code style={{ 
                background: '#e0f2fe',
                padding: '0.2rem 0.5rem',
                borderRadius: '4px'
              }}>.env</code> (see <code style={{ 
                background: '#e0f2fe',
                padding: '0.2rem 0.5rem',
                borderRadius: '4px'
              }}>.env.example</code>). Run migrations: <code style={{ 
                background: '#e0f2fe',
                padding: '0.2rem 0.5rem',
                borderRadius: '4px'
              }}>npm run db:migrate</code>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
