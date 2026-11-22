import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TrailPage from './TrailPage';

// Leaflet needs a real browser; the map has its own manual check (TASKS.md).
vi.mock('../components/trails/TrailMap', () => ({
  default: ({ label }: { label: string }) => <div role="region" aria-label={label} />,
}));

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TrekPoint" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="40.005" lon="-111.0"><name>Spring</name><desc>Dry by August</desc><type>Water</type></wpt>
  <wpt lat="40.006" lon="-111.0"><type>Hazard</type></wpt>
  <trk><name>Timp Summit</name><desc>Up the Aspen Grove side</desc><trkseg>
    <trkpt lat="40.0" lon="-111.0"><ele>2000</ele></trkpt><trkpt lat="40.01" lon="-111.0"><ele>2100</ele></trkpt>
  </trkseg></trk>
</gpx>`;

function respond(status: number, body = '') {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(status === 200 ? body : JSON.stringify({ error: 'x' }), { status }));
}

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/apps/:appId/t/:trailId" element={<TrailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('TrailPage', () => {
  it('shows the trail, its stats and markers, and loads the GPX once with the sign', async () => {
    const fetch = respond(200, GPX);
    show('/apps/trekpoint/t/timp-summit?s=aspen-grove');

    expect(await screen.findByRole('heading', { level: 1, name: 'Timp Summit' })).toBeTruthy();
    expect(screen.getByText('Up the Aspen Grove side')).toBeTruthy();
    expect(screen.getByText('0.7 mi')).toBeTruthy();
    expect(screen.getByText('328 ft')).toBeTruthy();
    expect(await screen.findByRole('region', { name: 'Map of Timp Summit' })).toBeTruthy();

    const markers = screen.getByRole('list');
    expect(markers.textContent).toContain('Spring · Water');
    expect(markers.textContent).toContain('Dry by August');
    expect(markers.textContent).toContain('Hazard');

    expect(screen.getAllByRole('link', { name: 'Download TrekPoint on the App Store' })[0].getAttribute('href')).toBe('https://apps.apple.com/app/id6743042859');
    const download = screen.getByRole('link', { name: 'Download GPX' });
    expect(download.getAttribute('href')).toBe('/api/apps/trekpoint/trails/timp-summit');
    expect(download.getAttribute('download')).toBe('timp-summit.gpx');

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/apps/trekpoint/trails/timp-summit?s=aspen-grove');
    await waitFor(() => expect(document.title).toBe('Timp Summit · Jordan Christensen'));
  });

  it('downloads the GPX it already has, so saving it isn\'t counted as another scan', async () => {
    const fetch = respond(200, GPX);
    const createObjectURL = vi.fn(() => 'blob:trail');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    show('/apps/trekpoint/t/timp-summit');

    await userEvent.click(await screen.findByRole('link', { name: 'Download GPX' }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/apps/trekpoint/trails/timp-summit'); // no s, no query string
  });

  it.each([404, 410])('a %i shows "This trail isn\'t available" with the App Store link', async status => {
    respond(status);
    show('/apps/trekpoint/t/gone-trail?s=gate');
    expect(await screen.findByRole('heading', { name: "This trail isn't available" })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Download TrekPoint on the App Store' })).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Trail Not Available · Jordan Christensen'));
  });

  it('other failures offer a retry, which loads it again', async () => {
    const fetch = respond(500);
    show('/apps/trekpoint/t/timp-summit');
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    expect(screen.getByText("couldn't load this trail")).toBeTruthy();

    fetch.mockResolvedValue(new Response(GPX, { status: 200 }));
    await userEvent.click(retry);
    expect(await screen.findByRole('heading', { level: 1, name: 'Timp Summit' })).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('a file that isn\'t GPX is a load error, not a crash', async () => {
    respond(200, '<html>oops</html>');
    show('/apps/trekpoint/t/timp-summit');
    expect(await screen.findByText("couldn't load this trail")).toBeTruthy();
  });

  it('apps without trails get the not-found page, without a request', async () => {
    const fetch = respond(200, GPX);
    show('/apps/flask-master/t/timp-summit');
    await waitFor(() => expect(document.title).toBe('Not Found · Jordan Christensen'));
    expect(fetch).not.toHaveBeenCalled();
  });
});
