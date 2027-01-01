import { fireEvent, screen, waitFor, act } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RecentlyDeletedCard } from "../src/components/RecentlyDeletedCard";
import { AdminRestore } from "../src/components/AdminRestore";
import { SettingsPage } from "../src/pages/SettingsPage";
import { HelpPage } from "../src/pages/HelpPage";
import { useLocation, useNavigate } from "react-router-dom";
import { clearAuth, deleteHelpQuestion, deletedTaskRequest, getUsername, setAuth } from "../src/app/storage";
import { refreshTimeZone } from "../src/app/timeZones";
import i18n from "../src/i18n";
import { renderWithProviders } from "./test-utils";

const now = '2020-01-01T00:00:00Z';
const row = (i: number) => ({ id: String(i), title: '**Report ' + i + '**', date: '2020-01-01',
  deletionId: 'group', deletedAt: now, restorableUntil: '2020-01-01T00:42:00Z' });
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i));
const reload = vi.fn(), toast = vi.fn();
const fetcher = vi.fn<typeof fetch>();
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
function recent(admin = false) {
  return renderWithProviders(<RecentlyDeletedCard username="ann" isAdmin={admin} reload={reload} showToast={toast}/>);
}
beforeEach(async () => {
  localStorage.clear();
  setAuth('ann');
  await i18n.changeLanguage('en');
  vi.clearAllMocks();
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => vi.unstubAllGlobals());

it('groups and folds deletions, uses server time, and restores once', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 3, tasks: rows(12) }));
  recent();
  expect(fetcher).not.toHaveBeenCalled();
  click('Recently deleted');
  await screen.findByText('42 minutes left');
  expect(screen.getByText('3 older tasks. Ask the admin to bring them back within 30 days.')).toBeVisible();
  expect(screen.getAllByText('2020-01-01')).toHaveLength(5);
  expect(screen.queryByText('Report 5')).toBeNull();
  expect(screen.getByRole('link', { name: 'Ask the admin' })).toHaveAttribute('href','/help?ask=restore');
  click(/Show all 12.*Report 0/);
  await screen.findByText('Report 11');
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  click(/Restore all 12.*Report 0/);
  click(/Restore all 12.*Report 0/);
  expect(screen.getByRole('button', { name: 'Restore Report 1' })).toBeDisabled();
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ deletionId: 'group' });
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [] }));
  finish(Response.json({ restored: 3, tooLate: 1 }));
  await screen.findByText('Nothing was deleted in the last hour.');
  expect(toast.mock.calls[0][0]).toBe('Restored 3 tasks. 1 was deleted more than an hour ago.');
  expect(reload).toHaveBeenCalledOnce();
});

it.each([410,404])('handles restore response %i without signing out', async status => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 1, tasks: [row(0)] }))
    .mockResolvedValueOnce(Response.json({}, { status })).mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [] }));
  recent(true);
  click('Recently deleted');
  await screen.findByText('1 older task. Restore it under Restore for a user.');
  expect(screen.queryByRole('link', { name: 'Ask the admin' })).toBeNull();
  click('Restore Report 0');
  await screen.findByText('Nothing was deleted in the last hour.');
  expect(toast.mock.calls[0][0]).toBe(status === 410 ? 'This was deleted more than an hour ago.' : 'This was already restored.');
  expect(getUsername()).toBe('ann');
  expect(reload).toHaveBeenCalledTimes(status === 404 ? 1 : 0);
});

it('loads on focus, drops an answer after an account switch', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [] }));
  recent();
  click('Recently deleted');
  await screen.findByText('Nothing was deleted in the last hour.');
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.focus(window);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  setAuth('bob');
  await act(async () => finish(Response.json({ now, older: 0, tasks: rows(1) })));
  expect(screen.queryByText('Report 0')).toBeNull();
});

it('prefills and focuses the Help question without sending it', async () => {
  fetcher.mockResolvedValueOnce(Response.json([]));
  const scroll = vi.fn();
  Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  try {
    renderWithProviders(<HelpPage/>, '/help?ask=restore');
    const field = await screen.findByDisplayValue(/Please bring back tasks I deleted/);
    expect(field).toHaveFocus();
    expect(scroll.mock.contexts).toContain(field);
  } finally { Reflect.deleteProperty(HTMLTextAreaElement.prototype, 'scrollIntoView'); }
  expect(fetcher.mock.calls.every(([,opts]) => !opts?.method || opts.method === 'GET')).toBe(true);
});

it('selects a folded admin group and reports a partially completed restore', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, username: 'Ann', total: 1001, tasks: rows(201) }))
    .mockResolvedValueOnce(Response.json({ restored: 200 })).mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ now, username: 'Ann', total: 1, tasks: [row(200)] }));
  renderWithProviders(<AdminRestore username="ann" reload={reload}/>);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ann' } });
  click('Show deleted tasks');
  await screen.findByText('Only the newest 1000 are shown.');
  expect(screen.getByRole('checkbox', { name: /All 201 tasks.*Report 0/ }).closest('label')).toBeVisible();
  expect(screen.getByText('All 201 tasks')).toBeVisible();
  expect(screen.getAllByText('Deleted ' + new Date(now).toLocaleDateString('en') + ', ' + new Date(now).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }))).toHaveLength(1);
  expect(screen.getAllByText('2020-01-01')).toHaveLength(5);
  const checks = screen.getAllByRole('checkbox');
  fireEvent.click(checks[1]);
  expect(checks[0]).toBePartiallyChecked();
  fireEvent.click(checks[0]);
  click('Restore 201 tasks');
  await screen.findByText(/Restored 200 tasks.*rest/i);
  await screen.findByText(/You are no longer an admin/);
  expect(fetcher.mock.calls.slice(1,3).map(([,opts]) => JSON.parse(String(opts?.body)).ids.length)).toEqual([200,1]);
  expect(reload).toHaveBeenCalledOnce();
});

it('flushes queued changes before listing or restoring and offers a retry after failure', async () => {
  const queue = () => localStorage.setItem('tasktide_tasks_sync_queue_v1:ann', JSON.stringify([{ type: 'delete', taskId: 'queued' }]));
  queue();
  fetcher.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ now, tasks: rows(1), older: 0 }));
  recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/tasks/queued', '/api/tasks/deleted']);
  queue();
  fetcher.mockRejectedValueOnce(new Error('offline'));
  click('Restore Report 0');
  await screen.findByText('This needs a connection.');
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe('/api/tasks/queued');
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(reload).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ now, tasks: rows(1), older: 0 }));
  click('Try again');
  await screen.findByText('Report 0');
  queue();
  fetcher.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ restored: 1, tooLate: 0 }))
    .mockResolvedValueOnce(Response.json({ now, tasks: [], older: 0 }));
  click('Restore Report 0');
  await screen.findByText('Nothing was deleted in the last hour.');
  expect(fetcher.mock.calls.slice(-3).map(([url]) => url)).toEqual(['/api/tasks/queued','/api/tasks/restore','/api/tasks/deleted']);
  expect(toast.mock.calls[0][0]).toBe('Restored 1 task.');
});

it('uses the first expiry of a group and refreshes once it passes', async () => {
  const task = { ...row(1), restorableUntil: '2020-01-01T00:00:01Z' };
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [row(0), task] }))
    .mockResolvedValueOnce(Response.json({ now: task.restorableUntil, older: 1, tasks: [row(0)] }));
  recent();
  click('Recently deleted');
  await screen.findByText('Less than a minute left');
  await waitFor(() => expect(screen.queryByText('Report 1')).toBeNull(), { timeout: 3500 });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('shows individual legacy deletions and restore messages in Chinese', async () => {
  await i18n.changeLanguage('zh');
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 1, tasks: rows(2).map(task => ({ ...task, deletionId: null })) }))
    .mockResolvedValueOnce(Response.json({ restored: 1, tooLate: 0 })).mockResolvedValueOnce(Response.json({ now, tasks: [], older: 0 }));
  recent();
  click('最近删除');
  await screen.findByText('Report 1');
  expect(screen.queryByRole('button', { name: /恢复全部/ })).toBeNull();
  expect(screen.getAllByText('剩余 42 分钟')).toHaveLength(2);
  click('恢复 Report 1');
  await screen.findByText('最近一小时内没有删除任务。');
  expect(toast.mock.calls[0][0]).toBe('已恢复 1 个任务。');
});

it('discards admin results when the name changes and distinguishes unknown and empty accounts', async () => {
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({}, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ username: 'bob', now, total: 0, tasks: [] }));
  renderWithProviders(<AdminRestore username="ann" reload={reload}/>);
  const change = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });
  change('first');
  click('Show deleted tasks');
  change('missing');
  click('Show deleted tasks');
  await screen.findByText('No such user.');
  await act(async () => finish(Response.json({ username: 'first', total: 1, tasks: rows(1), now })));
  expect(screen.queryByText('Report 0')).toBeNull();
  change('bob');
  click('Show deleted tasks');
  await screen.findByText('No deleted tasks in the last 30 days.');
  change('someone');
  expect(screen.queryByText('No deleted tasks in the last 30 days.')).toBeNull();
});

it('ignores a restore reply after signout', async () => {
  let finish!: (response: Response) => void;
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: rows(1) }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  click('Restore Report 0');
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  localStorage.removeItem('tasktide_username');
  await act(async () => finish(Response.json({ restored: 1, tooLate: 0 })));
  expect(reload).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it('keeps an existing help draft and removes only the ask parameter', async () => {
  function HelpRoute() {
    const navigate = useNavigate();
    const location = useLocation();
    return <><HelpPage/><button onClick={() => navigate('/help?ask=restore&keep=yes')}>Open request</button>
      <output>{location.search}</output></>;
  }
  fetcher.mockResolvedValueOnce(Response.json([]));
  renderWithProviders(<HelpRoute/>, '/help');
  const field = screen.getByRole('textbox');
  fireEvent.change(field, { target: { value: 'My question' } });
  click('Open request');
  await screen.findByText('?keep=yes');
  expect(field).toHaveValue('My question');
  expect(field).toHaveFocus();
});

it('keeps restore disabled until the refreshed list arrives', async () => {
  let finish!: (response: Response) => void;
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: rows(1) }))
    .mockResolvedValueOnce(Response.json({ restored: 1, tooLate: 0 }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  click('Restore Report 0');
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
  expect(screen.getByRole('button', { name: 'Restore Report 0' })).toBeDisabled();
  await act(async () => finish(Response.json({ now, tasks: [], older: 0 })));
});

it('a stale 403 cannot clear a subsequent login', async () => {
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = recent();
  click('Recently deleted');
  await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
  clearAuth();
  view.unmount();
  setAuth('ann');
  await act(async () => finish(Response.json({}, { status: 403 })));
  expect(getUsername()).toBe('ann');
});

it.each(['field', 'body'])('restores selected admin tasks and leaves %s focus alone on the next edit', async focus => {
  fetcher.mockResolvedValueOnce(Response.json({ username: 'Bob', now, total: 2, tasks: rows(2) }))
    .mockResolvedValueOnce(Response.json({ restored: 1 }))
    .mockResolvedValueOnce(Response.json({ username: 'Bob', now, total: 1, tasks: [row(1)] }));
  renderWithProviders(<AdminRestore username="ann" reload={reload}/>);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'bob' } });
  click('Show deleted tasks');
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Report 0' }));
  click('Restore 1 task');
  await screen.findByText('Restored 1 task.');
  await waitFor(() => expect(screen.queryByText('Report 0')).toBeNull());
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({ username: 'Bob', ids: ['0'] });
  expect(reload).not.toHaveBeenCalled();
  const field = screen.getByRole('textbox');
  if (focus === 'field') field.focus();
  fireEvent.change(field, { target: { value: 'c' } });
  expect(focus === 'field' ? field : document.body).toHaveFocus();
});

it('Settings drops open recovery results when another tab changes accounts', async () => {
  fetcher.mockImplementation(async url => Response.json(String(url).endsWith('/tasks/deleted')
    ? { now, tasks: rows(1), older: 0 } : {}));
  settings();
  click('Recently deleted');
  await screen.findByText('Report 0');
  act(() => {
    localStorage.setItem('tasktide_username', 'bob');
    window.dispatchEvent(new StorageEvent('storage', { key: 'tasktide_username', newValue: 'bob' }));
  });
  expect(screen.queryByText('Report 0')).toBeNull();
  click('Recently deleted');
  await screen.findByText('This needs a connection.');
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/tasks/deleted'))).toHaveLength(1);
});

function settings(route = "/settings/tasks") {
  return renderWithProviders(<SettingsPage tasks={[]} setTasks={vi.fn()} getTasks={() => []} ensureTasksLoaded={async () => true}
    onImportSuccess={reload} showToast={toast} installPrompt={null} onInstallPromptConsumed={vi.fn()}
    onLogout={vi.fn()} avatarUrl={null} onAvatarChange={vi.fn()}/>, route);
}

it.each(['USER','ADMIN'] as const)('Settings shows admin restore according to the %s role', role => {
  setAuth('ann', role);
  fetcher.mockImplementation(async () => Response.json({}));
  settings('/settings/admin');
  expect(Boolean(screen.queryByRole('heading', { name: 'Restore for a user' }))).toBe(role === 'ADMIN');
});

it('shows loading, rounds down and updates the countdown while open', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [{ ...row(0), restorableUntil: '2020-01-01T00:01:01Z' }] }));
  recent();
  click('Recently deleted');
  expect(screen.getByText(/Loading/)).toBeVisible();
  await screen.findByText('1 minute left');
  await screen.findByText('Less than a minute left', {}, { timeout: 3200 });
});

it('coalesces visible and focus refreshes', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [] }))
    .mockImplementationOnce(() => new Promise(() => {}));
  recent();
  click('Recently deleted');
  await screen.findByText('Nothing was deleted in the last hour.');
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  fireEvent.focus(window);
  await act(async () => {});
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it.each([401,403])('Settings keeps the authentication message open after %i', async status => {
  fetcher.mockImplementation(async url => String(url).endsWith('/tasks/restore')
    ? Response.json({}, { status }) : Response.json({ now, older: 0, tasks: rows(1) }));
  settings();
  click('Recently deleted');
  await screen.findByText('Report 0');
  click('Restore Report 0');
  await screen.findByText('Please sign in again.');
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'tasktide_username', newValue: null })));
  expect(screen.getByText('Please sign in again.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Recently deleted' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(getUsername()).toBeNull();
});

it.each([500,0])('reloads after an uncertain restore response %i', async status => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: rows(1) }));
  if (status) fetcher.mockResolvedValueOnce(Response.json({}, { status }));
  else fetcher.mockRejectedValueOnce(new Error('offline'));
  recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  click('Restore Report 0');
  await screen.findByText(status ? 'Something went wrong. Please try again.' : 'This needs a connection.');
  expect(reload).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

it('reports refused queued writes when listing and together with the restore result', async () => {
  const queue = () => localStorage.setItem('tasktide_tasks_sync_queue_v1:ann', JSON.stringify([{ type: 'create', task: { id: 'queued' } }]));
  const refusal = () => Response.json({ error: 'Invalid task' }, { status: 400 });
  fetcher.mockResolvedValueOnce(refusal()).mockResolvedValueOnce(Response.json({ now, older: 0, tasks: rows(1) }))
    .mockResolvedValueOnce(refusal()).mockResolvedValueOnce(Response.json({ restored: 1, tooLate: 0 }))
    .mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [] }));
  queue();
  recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  expect(toast.mock.calls[0][0]).toBe('Some task changes could not be saved.');
  queue();
  click('Restore Report 0');
  await screen.findByText('Nothing was deleted in the last hour.');
  expect(toast.mock.lastCall?.[0]).toContain('Some task changes could not be saved.');
  expect(toast.mock.lastCall?.[0]).toContain('Restored 1 task.');
  expect(screen.getByRole('button', { name: 'Recently deleted' })).toHaveFocus();
});

function adminSearch(target = 'ann') {
  const view = renderWithProviders(<AdminRestore username="ann" reload={reload}/>);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: target } });
  click('Show deleted tasks');
  return view;
}

it.each([401,500])('admin search reports response %i and permits retry', async status => {
  fetcher.mockResolvedValueOnce(Response.json({}, { status }));
  adminSearch();
  await screen.findByText(status === 401 ? 'Please sign in again.' : 'Something went wrong. Please try again.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

it.each(['leave', 'switch', 'signout'])('handles %s during admin batch restore', async action => {
  let finish!: (response: Response) => void;
  fetcher.mockResolvedValueOnce(Response.json({ username: 'Ann', total: 201, tasks: rows(201) }))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ restored: 1 }));
  const view = adminSearch();
  fireEvent.click((await screen.findAllByRole('checkbox'))[0]);
  click('Restore 201 tasks');
  expect(screen.getByRole('textbox')).toBeDisabled();
  expect(screen.getAllByRole('checkbox').every(box => (box as HTMLInputElement).disabled)).toBe(true);
  if (action === 'leave') view.unmount();
  if (action === 'switch') setAuth('bob');
  if (action === 'signout') clearAuth();
  await act(async () => finish(Response.json({ restored: 200 })));
  expect(fetcher).toHaveBeenCalledTimes(action === 'leave' ? 3 : 2);
  expect(reload).toHaveBeenCalledTimes(action === 'leave' ? 1 : 0);
  expect(screen.queryByText(/Restored 200 tasks/)).toBeNull();
});

it('sorts dated tasks naturally, with undated tasks last', async () => {
  const tasks = ['Undated', 'Unit 10', 'Unit 9', 'Earlier'].map((title, i) => ({
    ...row(i), title, date: [null,'2026-12-25','2026-12-25','2026-12-24'][i],
  }));
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks }));
  recent();
  click('Recently deleted');
  await screen.findByText('Earlier');
  expect(screen.getAllByRole('button', { name: /^Restore (?!all)/ }).map(button => button.getAttribute('aria-label')))
    .toEqual(['Restore Earlier','Restore Unit 9','Restore Unit 10','Restore Undated']);
});

it('shows the new recent list after an admin restores an own task and focuses the admin header', async () => {
  setAuth('ann', 'ADMIN');
  let restored = false;
  const recentRequests = vi.fn();
  const deleted = () => restored ? [] : rows(1);
  fetcher.mockImplementation(async url => {
    if (String(url).endsWith('/admin/restore')) { restored = true; return Response.json({ restored: 1 }); }
    if (String(url).endsWith('/tasks/deleted')) recentRequests();
    return Response.json({ now, username: 'Ann', total: deleted().length, tasks: deleted(), older: 0 });
  });
  settings();
  click('Recently deleted');
  await screen.findByText('Report 0');
  fireEvent.click(screen.getByRole("link", { name: /^Admin/ }));
  const field = screen.getByRole('textbox', { name: 'Username' });
  fireEvent.change(field, { target: { value: 'ann' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  const box = await screen.findByRole('checkbox', { name: 'Report 0' });
  expect(screen.queryByRole('checkbox', { name: /group|All 1 task/i })).toBeNull();
  const deletedAt = new Date(now);
  expect(screen.getByText('Deleted ' + deletedAt.toLocaleDateString('en') + ', ' + deletedAt.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' }))).toBeVisible();
  fireEvent.click(box);
  screen.getByRole('button', { name: 'Restore 1 task' }).focus();
  click('Restore 1 task');
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Restore for a user' })).toHaveFocus());
  expect(recentRequests).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('link', { name: /^Tasks/ }));
  click('Recently deleted');
  await screen.findByText('Nothing was deleted in the last hour.');
  expect(recentRequests).toHaveBeenCalledTimes(2);
});

it('uses the Chinese partial restore message', () => {
  expect(i18n.t('restore.expired', { lng: 'zh', count: 2 })).toBe('另有 2 个任务已删除超过一小时，未能恢复。');
});

it('refreshes an open list even if a pre-restore focus request is still pending', async () => {
  let finish!: (response: Response) => void;
  const list = (tasks: ReturnType<typeof rows>) => Response.json({ now, tasks, older: 0 });
  fetcher.mockResolvedValueOnce(list(rows(1)))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(list([]));
  recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  fireEvent.focus(window);
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  fireEvent(window, new Event('own-tasks-restored'));
  await screen.findByText('Nothing was deleted in the last hour.');
  await act(async () => finish(list(rows(1))));
  expect(screen.queryByText('Report 0')).toBeNull();
});

it('reloads own tasks after a restore response is lost while away from Settings', async () => {
  let fail!: (err: Error) => void;
  fetcher.mockResolvedValueOnce(Response.json({ now, tasks: rows(1), older: 0 }))
    .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  const view = recent();
  click('Recently deleted');
  await screen.findByText('Report 0');
  click('Restore Report 0');
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  view.unmount();
  await act(async () => fail(new Error('lost response')));
  expect(reload).toHaveBeenCalledOnce();
  expect(toast).not.toHaveBeenCalled();
});

it.each(['switch','signout'])('ignores an admin search that finishes after %s', async action => {
  let finish!: (response: Response) => void;
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  adminSearch();
  if (action === 'switch') setAuth('bob');
  else clearAuth();
  await act(async () => finish(Response.json({ now, username: 'Ann', tasks: rows(1), total: 1 })));
  expect(screen.queryByText('Report 0')).toBeNull();
  expect(reload).not.toHaveBeenCalled();
});

it.each([0,500])('refreshes own tasks after an uncertain admin restore response %i', async status => {
  fetcher.mockResolvedValueOnce(Response.json({ username: 'Ann', total: 1, tasks: rows(1) }));
  if (status) fetcher.mockResolvedValueOnce(Response.json({}, { status }));
  else fetcher.mockRejectedValueOnce(new Error('offline'));
  fetcher.mockResolvedValueOnce(Response.json({ username: 'Ann', total: 0, tasks: [] }));
  adminSearch();
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Report 0' }));
  click('Restore 1 task');
  await screen.findByText('No deleted tasks in the last 30 days.');
  expect(screen.getByText(status ? 'Something went wrong. Please try again.' : 'This needs a connection.')).toBeVisible();
  expect(reload).toHaveBeenCalledOnce();
});

it.each(['recent','admin'])('distinguishes an unreadable %s response from being offline', async card => {
  fetcher.mockResolvedValueOnce(new Response('invalid JSON'));
  if (card === 'recent') {
    recent();
    click('Recently deleted');
  } else adminSearch();
  await screen.findByText('Something went wrong. Please try again.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

it.each(['recent', 'admin'])('preserves another field’s focus after a %s restore', async card => {
  const list = (count: number) => Response.json({ now, older: 0, username: 'ann', total: count, tasks: rows(count) });
  let finish!: (response: Response) => void;
  fetcher.mockResolvedValueOnce(list(1))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(list(0));
  renderWithProviders(<><input aria-label="Elsewhere"/>{card === 'recent'
    ? <RecentlyDeletedCard username="ann" isAdmin={false} reload={reload} showToast={toast}/>
    : <AdminRestore username="ann" reload={reload}/>}</>);
  if (card === 'recent') {
    click('Recently deleted');
    await screen.findByText('Report 0');
    click('Restore Report 0');
  } else {
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'ann' } });
    click('Show deleted tasks');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Report 0' }));
    click('Restore 1 task');
  }
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  const field = screen.getByLabelText('Elsewhere');
  field.focus();
  await act(async () => finish(Response.json({ restored: 1, tooLate: 0 })));
  expect(field).toHaveFocus();
});

it('reports expiry when the shared username is already gone', async () => {
  recent();
  localStorage.removeItem('tasktide_username');
  click('Recently deleted');
  await screen.findByText('Please sign in again.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

it.each(['before search', 'during search', 'on profile refresh', 'while idle'])('keeps admin recovery available after expiry %s', async timing => {
  setAuth('ann', 'ADMIN');
  let finish!: (response: Response) => void;
  fetcher.mockImplementation(async url => {
    if (String(url).endsWith('/tasks/deleted')) return Response.json({}, { status: 401 });
    if (String(url).endsWith('/admin/deleted-tasks')) return new Promise(resolve => { finish = resolve; });
    return Response.json({});
  });
  settings();
  fireEvent.click(screen.getByRole("link", { name: /^Admin/ }));
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'bob' } });
  if (timing === 'during search') click('Show deleted tasks');
  await act(async () => { await expect(deletedTaskRequest('/tasks/deleted')).rejects.toThrow(); });
  if (timing === 'before search') click('Show deleted tasks');
  if (timing === 'during search') await act(async () => finish(Response.json({ username: 'bob', total: 1, tasks: rows(1) })));
  if (timing === 'on profile refresh') fireEvent(window, new StorageEvent('storage'));
  expect(screen.getByText('Please sign in again.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Show deleted tasks' })).toBeEnabled();
  expect(screen.queryByText('Report 0')).toBeNull();
  act(() => clearAuth());
  expect(screen.queryByRole('heading', { name: 'Restore for a user' })).toBeNull();
});

it.each([{ isComposing: true }, { keyCode: 229 }])('ignores Enter during composition %j', async guard => {
  fetcher.mockResolvedValue(Response.json({ username: 'bob', total: 0, tasks: [] }));
  renderWithProviders(<AdminRestore username="ann" reload={reload}/>);
  const field = screen.getByRole('textbox');
  fireEvent.change(field, { target: { value: 'bob' } });
  fireEvent.keyDown(field, { key: 'Enter', ...guard });
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: 'Enter' });
  await screen.findByText('No deleted tasks in the last 30 days.');
});

it.each(['load', 'restore'].flatMap(operation => ['close', 'leave'].map(action => [operation, action])))(
  'reports a refused write during %s after %s', async (operation, action) => {
    let refuse!: (response: Response) => void;
    const view = recent();
    if (operation === 'restore') {
      fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: rows(1) }));
      click('Recently deleted');
      await screen.findByText('Report 0');
    }
    localStorage.setItem('tasktide_tasks_sync_queue_v1:ann', JSON.stringify([{ type: 'create', task: { id: 'queued' } }]));
    fetcher.mockImplementationOnce(() => new Promise(resolve => { refuse = resolve; }))
      .mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [], restored: 1, tooLate: 0 }))
      .mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [] }));
    click(operation === 'restore' ? 'Restore Report 0' : 'Recently deleted');
    await waitFor(() => expect(refuse).toBeTypeOf('function'));
    if (action === 'leave') view.unmount();
    else click('Recently deleted');
    await act(async () => refuse(Response.json({ error: 'Invalid task' }, { status: 400 })));
    expect(toast.mock.calls.filter(([message]) => message.includes('Some task changes could not be saved.'))).toHaveLength(1);
  });

it('locks a recent restore before React renders the disabled button', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: rows(1) }))
    .mockImplementation(() => new Promise(() => {}));
  recent();
  click('Recently deleted');
  const button = await screen.findByRole('button', { name: 'Restore Report 0' });
  await act(async () => { button.click(); button.click(); });
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/tasks/restore'))).toHaveLength(1);
});

it('stops before the third admin batch when the second fails', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ username: 'Ann', total: 450, tasks: rows(450) }))
    .mockResolvedValueOnce(Response.json({ restored: 200 }))
    .mockResolvedValueOnce(Response.json({}, { status: 500 }))
    .mockImplementation(async () => Response.json({ username: 'Ann', total: 250, tasks: [row(200)] }));
  adminSearch();
  fireEvent.click(await screen.findByRole('checkbox', { name: /All 450 tasks/ }));
  click('Restore 450 tasks');
  await screen.findByText('Report 200');
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/admin/restore'))).toHaveLength(2);
});

it('keeps the recent card open when another window ends the session during loading', async () => {
  let finish!: (response: Response) => void;
  fetcher.mockImplementation(async url => String(url).endsWith('/tasks/deleted')
    ? new Promise(resolve => { finish = resolve; }) : Response.json({}));
  settings();
  click('Recently deleted');
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  act(() => {
    localStorage.removeItem('tasktide_username');
    window.dispatchEvent(new StorageEvent('storage', { key: 'tasktide_username', newValue: null }));
  });
  await act(async () => finish(Response.json({ now, tasks: rows(1), older: 0 })));
  expect(screen.getByRole('button', { name: 'Recently deleted' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('Please sign in again.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  expect(screen.queryByText('Report 0')).toBeNull();
});

it.each(['ADMIN', 'USER'] as const)('discards the previous admin search on a switch to a %s', async role => {
  setAuth('ann', 'ADMIN');
  fetcher.mockImplementation(async () => Response.json({ username: 'alice', total: 1, tasks: rows(1) }));
  settings();
  fireEvent.click(screen.getByRole("link", { name: /^Admin/ }));
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'alice' } });
  click('Show deleted tasks');
  await screen.findByText('Report 0');
  act(() => { setAuth('bob', role); window.dispatchEvent(new StorageEvent('storage')); });
  expect(screen.queryByText('Report 0')).toBeNull();
  if (role === 'ADMIN') {
    expect(screen.getByLabelText('Username')).toHaveValue('');
  } else expect(screen.queryByRole('heading', { name: 'Restore for a user' })).toBeNull();
});

it('asks for a new sign-in when a listed task is restored after another request ended the session', async () => {
  setAuth('ann', 'USER');
  fetcher.mockImplementation(async url => String(url).endsWith('/tasks/deleted')
    ? Response.json({ now, older: 0, tasks: rows(1) }) : Response.json({}, { status: 401 }));
  settings();
  click('Recently deleted');
  await screen.findByText('Report 0');
  fetcher.mockImplementation(async () => Response.json({}, { status: 401 }));
  await act(async () => { await expect(deletedTaskRequest('/tasks/restore', { id: 'x' })).rejects.toThrow(); });
  if (screen.queryByRole('button', { name: 'Restore Report 0' })) click('Restore Report 0');
  expect(screen.getByText('Please sign in again.')).toBeVisible();
  expect(screen.queryByText('Report 0')).toBeNull();
});

it('forgets an earlier expiry after signing in again, so a later sign-out leaves nothing behind', async () => {
  setAuth('ann', 'ADMIN');
  let expired = true;
  fetcher.mockImplementation(async url => expired ? Response.json({}, { status: 401 })
    : Response.json(String(url).endsWith('/admin/deleted-tasks') ? { username: 'bob', total: 1, tasks: rows(1) } : { now, older: 0, tasks: [] }));
  settings();
  await act(async () => { await expect(deletedTaskRequest('/tasks/deleted')).rejects.toThrow(); });
  expired = false;
  act(() => {
    localStorage.setItem('tasktide_username', 'ann');
    localStorage.setItem('tasktide_user_role', 'ADMIN');
    window.dispatchEvent(new StorageEvent('storage'));
  });
  fireEvent.click(screen.getByRole("link", { name: /^Admin/ }));
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'bob' } });
  click('Show deleted tasks');
  await screen.findByText('Report 0');
  act(() => {
    localStorage.removeItem('tasktide_username');
    localStorage.removeItem('tasktide_user_role');
    window.dispatchEvent(new StorageEvent('storage'));
  });
  expect(screen.queryByText('Report 0')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Restore for a user' })).toBeNull();
});

it("shows the local day for a deleted one-time task that follows", async () => {
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
    .mockReturnValue({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "America/Toronto" });
  refreshTimeZone();
  try {
    const schedule = { date: "2026-01-10", startTime: "22:00", timeZone: "America/Vancouver" };
    fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [
      { ...row(0), ...schedule, type: "ONCE" },
      { ...row(1), ...schedule, type: "ONCE", timeMode: "keep" },
      { ...row(2), ...schedule, type: "RECURRING" },
    ] }));
    recent();
    click("Recently deleted");
    expect(await screen.findByText("2026-01-11")).toBeVisible();
    expect(screen.getAllByText("2026-01-10")).toHaveLength(2);
  } finally {
    spy.mockRestore();
    refreshTimeZone();
  }
});

it("keeps the session when an admin action is forbidden", async () => {
  setAuth("ann", "ADMIN");
  fetcher.mockResolvedValueOnce(Response.json({ error: "Admin access required" }, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ error: "Forbidden" }, { status: 403 }));
  await expect(deleteHelpQuestion("one")).rejects.toThrow("Admin access required");
  expect(getUsername()).toBe("ann");
  renderWithProviders(<AdminRestore username="ann" reload={reload}/>);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ann" } });
  click("Show deleted tasks");
  expect(await screen.findByText(i18n.t("restore.forbidden"))).toBeVisible();
  expect(getUsername()).toBe("ann");
});

it("separates automatic cleanup and shows days remaining", async () => {
  fetcher.mockResolvedValueOnce(Response.json({ now, older: 0, tasks: [row(0), ...rows(2).map(item => ({
    ...item, id: "auto"+item.id, automatic: true, deletionId: "cleanup", restorableUntil: "2020-01-30T00:00:00Z",
  }))] }));
  recent();
  click("Recently deleted");
  expect(await screen.findByText("Cleaned up automatically")).toBeVisible();
  expect(screen.getByText("29 days left")).toBeVisible();
  expect(screen.getByText("42 minutes left")).toBeVisible();
  expect(screen.getByRole("button", { name: /Restore all 2/ })).toBeVisible();
});

it("hides the old unfinished tasks card when the account setting is unknown", async () => {
  fetcher.mockResolvedValue(Response.json({ username: "ann" }));
  await act(async () => { settings(); });
  expect(screen.queryByRole("heading", { name: "Old unfinished tasks" })).toBeNull();
  expect(screen.queryByRole("checkbox", { name: /delete .* after 90 days/i })).toBeNull();
});

it("explains cleanup and changes it only after the account accepts the switch", async () => {
  let finish!: (response: Response) => void;
  fetcher.mockImplementation(async url => {
    if (String(url).endsWith("/user/me")) return Response.json({ username: "ann", cleanupEnabled: true });
    if (String(url).endsWith("/user/cleanup")) return new Promise(resolve => { finish = resolve; });
    return Response.json({});
  });
  settings();
  const control = await screen.findByRole("checkbox", { name: "Delete them after 90 days" });
  const help = "You see a warning on Plan at least 30 days before. Removed tasks stay in Recently deleted for 30 days.";
  expect(screen.getByRole("heading", { name: "Old unfinished tasks" })).toBeVisible();
  expect(screen.getByText(help)).toBeVisible();
  expect(control).toHaveAccessibleDescription(help);
  expect(control).toBeChecked();
  fireEvent.click(control);
  expect(control).toBeDisabled();
  expect(control).toBeChecked();
  expect(fetcher).toHaveBeenCalledWith("/api/user/cleanup", expect.objectContaining({
    credentials: "include", method: "PUT", body: JSON.stringify({ enabled: false }),
  }));
  finish(Response.json({ enabled: false }));
  await waitFor(() => expect(control).not.toBeChecked());
  expect(control).toBeEnabled();
});
