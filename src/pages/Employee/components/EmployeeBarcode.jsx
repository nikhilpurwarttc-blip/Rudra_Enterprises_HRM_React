import { useEffect, useRef } from 'react';
import { renderEmployeeBarcode } from '../utils/employeeBarcode.utils';

const EmployeeBarcode = ({
  employeeCode,
  employeeName,
  className = '',
  width = 0,
  height = 80,
  margin = 10,
  showMetadata = true,
}) => {
  const barcodeRef = useRef(null);
  const placeholderRef = useRef(null);
  const code = String(employeeCode ?? '').trim();

  useEffect(() => {
    if (!barcodeRef.current || !code) return;

    const svg = barcodeRef.current;
    const render = () => {
      renderEmployeeBarcode(svg, code, { width, height, margin });
      svg.style.visibility = 'visible';
      if (placeholderRef.current) placeholderRef.current.hidden = true;
    };

    svg.replaceChildren();
    svg.style.visibility = 'hidden';
    if (placeholderRef.current) placeholderRef.current.hidden = false;

    if (typeof IntersectionObserver === 'undefined') {
      render();
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      render();
    }, { rootMargin: '300px' });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [code, width, height, margin]);

  if (!code) return null;

  return (
    <figure className={`relative flex min-h-[58px] min-w-[120px] max-w-full flex-col items-center justify-center rounded-lg border border-(--color-border) bg-white p-1 text-center ${className}`}>
      {/* {showMetadata && <figcaption className="mb-2 text-xs font-medium text-gray-600">Employee barcode</figcaption>} */}
      <span
        ref={placeholderRef}
        aria-hidden="true"
        className="h-10 w-28 animate-pulse rounded bg-gray-200"
      />
      <svg
        ref={barcodeRef}
        role="img"
        aria-label={`Barcode for ${employeeName}: ${code}`}
        className="absolute mx-auto h-auto max-w-full"
        style={{ visibility: 'hidden' }}
      />
      {showMetadata && (
        <>
          <p className="mt-1 text-sm font-semibold text-gray-900">{employeeName}</p>
          <p className="text-xs text-gray-600">{code}</p>
        </>
      )}
    </figure>
  );
};

export default EmployeeBarcode;
