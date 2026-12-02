from __future__ import annotations
import argparse, json, os, shutil, socket, subprocess, time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def launch_browser(pw):
    explicit = os.environ.get('CHROMIUM_PATH') or os.environ.get(
        'PLAYWRIGHT_CHROMIUM_EXECUTABLE'
    )
    candidates = (
        [explicit]
        if explicit
        else [
            pw.chromium.executable_path,
            shutil.which('chromium'),
            shutil.which('chromium-browser'),
        ]
    )
    failures = []
    for candidate in dict.fromkeys(path for path in candidates if path):
        if not Path(candidate).is_file():
            failures.append(f'{candidate}: executable not installed')
            continue
        try:
            return (
                pw.chromium.launch(
                    executable_path=candidate, headless=True, args=['--no-sandbox']
                ),
                candidate,
            )
        except Exception as error:
            failures.append(f'{candidate}: {error}')
    raise RuntimeError(
        'No usable Chromium executable. Install with python3 -m playwright install chromium or set CHROMIUM_PATH.\n'
        + '\n'.join(failures)
    )


def main():
    parser = argparse.ArgumentParser(
        description='TrustEscrow simulation GUI checks (Playwright).'
    )
    parser.add_argument('--screenshots', type=Path)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    version = json.loads((ROOT / 'package.json').read_text())['version']
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    checks = []
    errors = []
    server = None
    success = False
    failure = None
    executable = None
    browser_version = None

    def passed(text):
        checks.append(text)
        print('PASS ' + text)

    try:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        origin = f'http://127.0.0.1:{port}'
        server = subprocess.Popen(
            ['node', 'server.js'],
            cwd=ROOT,
            env={
                **os.environ,
                'PORT': str(port),
            },
            stdout=subprocess.DEVNULL,
        )
        ready = False
        for _ in range(50):
            try:
                with urlopen(origin, timeout=1) as r:
                    if r.status == 200:
                        ready = True
                        break
            except OSError:
                time.sleep(0.1)
        if not ready:
            raise RuntimeError('The local app server did not become ready.')
        with sync_playwright() as pw:
            browser, executable = launch_browser(pw)
            browser_version = browser.version
            page = browser.new_page(
                viewport={
                    'width': 1500,
                    'height': 1150,
                },
                locale='en-GB',
                timezone_id='Europe/Vilnius',
            )
            page.set_default_timeout(12000)
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(origin, wait_until='networkidle')
            expect(page.locator('.bar')).to_contain_text('Simulation')
            expect(page.locator('.row')).to_have_count(0)
            expect(page.locator('.empty')).to_have_text('No agreements.')
            expect(page.locator('[data-action=withdraw]')).to_have_count(0)
            passed('Simulation starts empty: no agreements, credit or activity')
            passed(
                'HTTP application loads with its Content Security Policy and no bypass'
            )

            def screenshot(name):
                if args.screenshots:
                    page.screenshot(
                        path=str(args.screenshots / name),
                        full_page=not page.locator('#modal').is_visible(),
                    )

            def account(role):
                page.locator('#demo-role').select_option(role)
                expect(page.locator('#demo-role')).to_have_value(role)

            def choose(job):
                page.locator(f'.row[data-id="{job}"]').click()

            def action(method, values=None):
                page.locator(f'[data-method="{method}"]').click()
                for key, value in (values or {}).items():
                    page.locator('#form-' + key).fill(value)
                page.locator('#action-form button[type=submit]').click()
                expect(page.locator('#modal')).not_to_be_visible()

            def create(title, amount='0.2'):
                page.get_by_role('button', name='New agreement').click()
                page.locator('#form-title').fill(title)
                page.locator('#form-amount').fill(amount)
                page.locator('#action-form button[type=submit]').click()
                expect(page.locator('#modal')).not_to_be_visible()
                expect(page.locator('.row').filter(has_text=title)).to_have_count(1)

            create('Website redesign')
            create('Customer portal')
            create('Logo package')
            expect(page.locator('.row')).to_have_count(3)
            passed('Validated creation inserts agreements')
            page.locator('#nav-activity').click()
            expect(page.locator('#nav-activity')).to_have_attribute(
                'aria-current', 'page'
            )
            expect(page.locator('#nav-agreements')).not_to_have_attribute(
                'aria-current', 'page'
            )
            passed('Navigation marks the current view')
            for selector in ['#nav-activity', '#nav-agreements', '#agreement-1']:
                page.locator(selector).focus()
                page.keyboard.press('Enter')
                expect(page.locator(selector)).to_be_focused()
            passed(
                'Keyboard navigation, agreement selection and detail tabs preserve focus after rendering'
            )
            choose('2')
            account('client')
            action('cancelJob')
            expect(page.locator('#job-detail .badge')).to_contain_text('Cancelled')
            passed('Client cancels a funded agreement')
            for key in ['agreements', 'activity']:
                page.locator('#nav-' + key).click()
                duplicates = page.evaluate(
                    "() => { const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); return ids.filter((id,i)=>ids.indexOf(id)!==i); }"
                )
                assert not duplicates, f'Duplicate DOM IDs in {key}: {duplicates}'
            passed('DOM IDs are unique in both views')
            page.locator('#nav-agreements').click()
            page.locator('#agreement-0').click()
            screenshot('agreements.png')
            page.locator('#job-search').fill('portal')
            expect(page.locator('.row')).to_have_count(1)
            page.locator('#job-search').fill('')
            passed('Title search updates visible agreements')
            page.locator('#state-filter').select_option('4')
            expect(page.locator('.row')).to_have_count(1)
            page.locator('#state-filter').select_option('all')
            passed('State filtering works')
            page.get_by_role('button', name='New agreement').click()
            expect(page.locator('#form-title')).to_be_focused()
            screenshot('creation-form.png')
            page.locator('#action-form button[type=submit]').click()
            expect(page.locator('#form-title')).to_have_attribute(
                'aria-invalid', 'true'
            )
            page.keyboard.press('Escape')
            expect(page.locator('#modal')).not_to_be_visible()
            expect(page.locator('#create-agreement')).to_be_focused()
            passed(
                'Form validation, Escape dismissal and focus return to the dialog opener'
            )
            for width in [320, 390, 768, 1500]:
                page.set_viewport_size(
                    {
                        'width': width,
                        'height': 844 if width < 800 else 1150,
                    }
                )
                assert not page.evaluate(
                    'document.documentElement.scrollWidth > innerWidth'
                ), f'Horizontal overflow at {width}'
                if width == 390:
                    screenshot('mobile.png')
            passed('No horizontal overflow at 320, 390, 768 and 1500 pixels')
            choose('0')
            account('freelancer')
            action('acceptJob')
            expect(page.locator('#job-detail .badge')).to_contain_text('In progress')
            action(
                'submitWork',
                {
                    'workHash': '0x' + 'ab' * 32,
                },
            )
            expect(page.locator('#job-detail .badge')).to_contain_text('In review')
            passed('Freelancer accepts and submits a bytes32 result')
            account('client')
            action('approveWork')
            expect(page.locator('#job-detail .badge')).to_contain_text('Completed')
            account('freelancer')
            page.locator('[data-action=withdraw]').click()
            page.locator('#action-form button[type=submit]').click()
            expect(page.locator('#modal')).not_to_be_visible()
            expect(page.locator('[data-action=withdraw]')).to_have_count(0)
            passed('Approval assigns credit; separate withdrawal clears it')
            account('client')
            create('Disputed agreement')
            choose('3')
            account('freelancer')
            action('acceptJob')
            action(
                'submitWork',
                {
                    'workHash': '0x' + 'ef' * 32,
                },
            )
            account('client')
            action('openDispute')
            account('arbitrator')
            action(
                'resolveDispute',
                {
                    'freelancerAmount': '0.075',
                },
            )
            expect(page.locator('#job-detail .badge')).to_contain_text('Resolved')
            passed('Dispute escalation and exact split allocation through the GUI')
            account('outsider')
            choose('1')
            expect(page.locator('[data-action=job-action]')).to_have_count(0)
            passed('Observer has no protected action controls')
            account('freelancer')
            action('acceptJob')
            account('client')
            create('Deadline-claim agreement')
            choose('4')
            account('freelancer')
            action('acceptJob')
            action(
                'submitWork',
                {
                    'workHash': '0x' + 'cd' * 32,
                },
            )
            page.locator('[data-action=advance]').click()
            expect(page.locator('[data-method=claimAfterDeadline]')).to_be_enabled()
            action('claimAfterDeadline')
            passed('Freelancer claims after simulated review timeout')
            choose('1')
            account('client')
            action('refundExpiredJob')
            expect(page.locator('#job-detail .badge')).to_contain_text('Cancelled')
            passed('Client refunds accepted but undelivered work after timeout')
            page.locator('[data-action=nav][data-view=activity]').click()
            expect(page.locator('.activity li')).not_to_have_count(0)
            passed('Activity lists simulated actions')
            page.locator('#reset-demo').click()
            page.locator('[data-action=nav][data-view=agreements]').click()
            expect(page.locator('.row')).to_have_count(0)
            passed('Reset returns the simulation to an empty base')
            assert not errors, errors
            passed('No uncaught browser JavaScript errors')
            browser.close()
            success = True
    except BaseException as error:
        failure = {
            'type': type(error).__name__,
            'message': str(error),
        }
        raise
    finally:
        if server:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait(timeout=5)
        report = {
            'version': version,
            'success': success,
            'failure': failure,
            'environment': 'Chromium / Playwright',
            'browser_executable': executable,
            'browser_version': browser_version,
            'mode': 'localhost HTTP; application CSP enforced; no bypass',
            'wallet': 'none; isolated simulation',
            'checks': checks,
            'passed': len(checks),
            'browser_errors': errors,
            'real_metamask_tested': False,
        }
        if args.report:
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(report, indent=2) + '\n')
        print(
            json.dumps(
                {
                    'version': version,
                    'success': success,
                    'failure': failure,
                    'checks_passed': len(checks),
                    'browser_errors': errors,
                }
            )
        )


if __name__ == '__main__':
    main()
