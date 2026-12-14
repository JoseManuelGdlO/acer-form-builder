from datetime import date
import os

import pytest
from connector import AISBrowser, STEP_DELAY_MS, TYPE_DELAY_MS, calendar_step, PortalChanged
from portal import MAX_READS, QUERY_CAP, PlaywrightPortal, PortalReadError, load_env

FORM = '#appointments_consulate_appointment_facility_id'


class _Loc:
    def __init__(self, page, present):
        self.page = page
        self.present = present

    def count(self):
        return 1 if self.present() else 0

    def click(self):
        self.page.clicks += 1
        self.page.phase += 1

    def wait_for(self, timeout=None, state=None):
        if not self.present():
            raise TimeoutError('form')

    def filter(self, has_text=None):
        return self

    @property
    def first(self):
        return self


class _Page:
    def __init__(self, links=True):
        self.clicks = 0
        self.phase = 0
        self.links = links
        self.gone = None

    def locator(self, selector):
        if selector == FORM:
            return _Loc(self, lambda: self.phase >= 2)
        if 'swal2' in selector or selector == 'button':
            return _Loc(self, lambda: False)
        return _Loc(self, lambda: self.links and self.phase < 2)

    @property
    def url(self):
        return self.gone or ''

    def wait_for_load_state(self, state):
        return None

    def goto(self, url, wait_until):
        self.gone = url
        self.phase = 2


def test_clicks_through_to_the_calendar_form():
    page = _Page()
    AISBrowser(page, '123456').open_schedule()
    assert page.clicks == 2
    assert page.gone is None


def test_steps_back_when_the_visible_month_is_past_the_range():
    assert calendar_step(date(2027, 8, 1), date(2026, 12, 31)) == 'prev'
    assert calendar_step(date(2026, 11, 1), date(2026, 12, 31)) == 'next'


class _Option:
    def __init__(self, page):
        self.page = page

    def count(self):
        return 1 if self.page.phase == 0 else 0

    def click(self):
        self.page.events.append('programe')
        self.page.phase = 1

    @property
    def first(self):
        return self


class _EnterPage:
    def __init__(self):
        self.phase = 0
        self.clicks = 0
        self.events = []
        self.gone = None

    def locator(self, selector):
        if selector == FORM:
            return _Loc(self, lambda: self.phase >= 2)
        if 'swal2' in selector or selector == 'button':
            return _Loc(self, lambda: False)
        return _Loc(self, lambda: self.phase >= 1)

    def get_by_text(self, pattern):
        return _Option(self)

    def wait_for_load_state(self, state):
        return None

    def goto(self, url, wait_until):
        self.gone = url

    @property
    def url(self):
        return self.gone or ''


def test_clicks_schedule_option_then_enters():
    page = _EnterPage()
    AISBrowser(page, '123456').open_schedule()
    assert page.events == ['programe']
    assert page.clicks == 1
    assert page.gone is None


def test_opens_the_form_directly_when_there_is_no_link():
    page = _Page(links=False)
    page.gone = 'https://ais.usvisa-info.com/es-mx/niv/groups'
    AISBrowser(page, '123456').open_schedule()
    assert page.clicks == 0
    assert page.gone.endswith('/schedule/123456/appointment')


def test_open_schedule_does_not_open_appointment_from_home():
    page = _Page(links=False)
    page.gone = 'https://ais.usvisa-info.com/es-mx/niv'
    with pytest.raises(PortalChanged):
        AISBrowser(page, '123456').open_schedule()
    assert page.gone.endswith('/niv')


class _LoginPage:
    def __init__(self, url, email=1):
        self.url = url
        self.email = email

    def locator(self, selector):
        class _Count:
            def count(_self):
                if 'swal' in selector:
                    return 0
                return self.email
        return _Count()


def test_login_counts_when_the_form_is_gone():
    portal = PlaywrightPortal()
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/users/sign_in', email=0)
    assert portal.session_started() is False
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/groups', email=0)
    assert portal.session_started() is True
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv', email=0)
    assert portal.session_started() is False
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/groups', email=1)
    assert portal.session_started() is False
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/schedule/123456/appointment', email=0)
    assert portal.session_started() is True


class _FillPage:
    def __init__(self, email_field=True, ready=True, stuck=False, check_sticks=True, token=True, break_type=False, hide_fails=False):
        self.fills = []
        self.typed = {}
        self.values = {}
        self.checked = False
        self.ready = ready
        self.stuck = stuck
        self.check_sticks = check_sticks
        self.token = token
        self.break_type = break_type
        self.hide_fails = hide_fails
        self.commits = 0
        self.notice = ''
        self.dialog = False
        self.pauses = []
        self.gone = None
        self.email_field = email_field

    def goto(self, url, wait_until):
        self.gone = url

    @property
    def url(self):
        return self.gone or ''

    def wait_for_load_state(self, state):
        return None

    def wait_for_timeout(self, ms):
        self.pauses.append(ms)

    def expect_navigation(self, timeout=None):
        class _Nav:
            def __enter__(_self):
                return _self

            def __exit__(_self, *_args):
                return False

        return _Nav()

    def evaluate(self, script):
        self.fills.append('scroll')

    def locator(self, selector):
        page = self
        if 'authenticity_token' in selector or 'csrf-token' in selector:
            present = page.token
        elif selector == '#user_email':
            present = self.email_field
        else:
            present = True
        if selector == 'label':
            present = True

        class Field:
            def count(self):
                if '.alert' in selector or selector.startswith('body'):
                    return 1 if page.notice else 0
                if 'swal2' in selector:
                    return 1 if page.dialog else 0
                return 1 if present else 0

            def click(self, **_kwargs):
                if 'swal2' in selector:
                    page.dialog = False
                    page.fills.append('OK')
                    return
                if 'iCheck' in selector or 'icheckbox' in selector or selector == '#policy_confirmed':
                    if page.check_sticks:
                        page.checked = True
                if 'commit' in selector:
                    page.commits += 1
                    if page.stuck and page.commits == 1:
                        page.dialog = True
                        page.notice = 'You need to sign in or sign up before continuing.'
                    else:
                        page.gone = 'https://ais.usvisa-info.com/es-mx/niv/groups'
                        page.notice = ''
                        page.dialog = False
                if selector not in ('#user_email', '#user_password'):
                    page.fills.append(selector)

            def inner_text(self):
                return page.notice

            def fill(self, value):
                if value == '':
                    page.values[selector] = ''

            def wait_for(self, state=None, timeout=None):
                if ('authenticity_token' in selector or 'csrf-token' in selector) and not page.token:
                    raise TimeoutError('token')
                if 'swal2' in selector and state == 'hidden' and page.hide_fails:
                    raise TimeoutError('still visible')
                if 'swal2' in selector and not page.dialog and state != 'hidden':
                    raise TimeoutError('modal')
                return None

            def is_visible(self):
                return 'swal2' in selector and page.dialog

            def press_sequentially(self, value, delay=0):
                if page.break_type:
                    raise RuntimeError('detached')
                page.fills.append(selector)
                page.typed[selector] = (value, delay)
                page.values[selector] = value

            def check(self):
                page.checked = True
                page.fills.append(selector)

            def input_value(self):
                return page.values.get(selector, '') if page.ready else ''

            def is_checked(self):
                return page.ready and page.checked

            def scroll_into_view_if_needed(self):
                return None

            def filter(self, has_text=None):
                return self

            @property
            def first(self):
                return self

        return Field()


def test_open_login_skips_fill_without_credentials():
    page = _FillPage()
    assert AISBrowser(page, '123456').open_login() is False
    assert page.fills == []
    assert page.gone.endswith('/users/sign_in')


def test_open_login_returns_false_when_the_token_is_missing():
    page = _FillPage(token=False)
    assert AISBrowser(page, '123456').open_login('a@b.c', 'secret') is False
    assert page.fills == []
    assert page.commits == 0


def test_open_login_returns_false_when_typing_fails():
    page = _FillPage(break_type=True)
    assert AISBrowser(page, '123456').open_login('a@b.c', 'secret') is False
    assert page.commits == 0


def test_open_login_returns_false_when_navigation_fails(capsys):
    page = _FillPage()

    def goto(url, wait_until):
        raise RuntimeError('net')

    page.goto = goto
    assert AISBrowser(page, '123456').open_login('a@b.c', 'secret') is False
    assert 'Inicio de sesión fallido: RuntimeError: net' in capsys.readouterr().err


def test_open_login_fills_when_credentials_are_passed():
    page = _FillPage()
    assert AISBrowser(page, '123456').open_login('a@b.c', 'secret') is True
    assert page.fills == [
        'scroll', '#user_email', '#user_password',
        '.iCheck-helper, .icheckbox', 'input[name="commit"]',
    ]
    assert page.typed == {
        '#user_email': ('a@b.c', TYPE_DELAY_MS),
        '#user_password': ('secret', TYPE_DELAY_MS),
    }
    assert page.pauses == [STEP_DELAY_MS, STEP_DELAY_MS, STEP_DELAY_MS]


def test_login_does_not_submit_when_policy_stays_unchecked():
    page = _FillPage(check_sticks=False)
    AISBrowser(page, '123456').open_login('a@b.c', 'secret')
    assert page.commits == 0
    assert 'input[name="commit"]' not in page.fills


def test_login_skips_policy_click_when_already_checked():
    page = _FillPage()
    page.checked = True
    AISBrowser(page, '123456').open_login('a@b.c', 'secret')
    assert page.commits == 1
    assert '.iCheck-helper, .icheckbox' not in page.fills


def test_open_login_clears_cookies_when_not_signed_in(monkeypatch):
    cleared = []
    portal = PlaywrightPortal()
    portal._context = type('Ctx', (), {'clear_cookies': lambda *a: cleared.append(True)})()
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/users/sign_in', email=1)
    portal._bot = AISBrowser(_FillPage(), '123456')
    monkeypatch.setenv('VISA_EMAIL', 'a@b.c')
    monkeypatch.setenv('VISA_PASSWORD', 'secret')
    assert portal.open_login() is True
    assert cleared == [True]
    assert portal._bot.page.commits == 1


def test_open_login_returns_false_when_credentials_are_missing(monkeypatch):
    monkeypatch.setattr('portal.load_env', lambda path=None: None)
    monkeypatch.delenv('VISA_EMAIL', raising=False)
    monkeypatch.delenv('VISA_PASSWORD', raising=False)
    cleared = []
    portal = PlaywrightPortal()
    portal._context = type('Ctx', (), {'clear_cookies': lambda *a: cleared.append(True)})()
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/users/sign_in', email=1)
    portal._bot = AISBrowser(_FillPage(), '123456')
    assert portal.open_login() is False
    assert cleared == []
    assert portal._bot.page.commits == 0
    assert portal._bot.page.gone.endswith('/users/sign_in')


def test_open_login_returns_false_when_the_form_crashes(monkeypatch):
    monkeypatch.setenv('VISA_EMAIL', 'a@b.c')
    monkeypatch.setenv('VISA_PASSWORD', 'secret')
    portal = PlaywrightPortal()
    portal._context = type('Ctx', (), {'clear_cookies': lambda *a: None})()
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/users/sign_in', email=1)

    class Boom:
        def open_login(self, email, password):
            raise RuntimeError('dom')

    portal._bot = Boom()
    assert portal.open_login() is False


def test_open_login_keeps_cookies_when_already_signed_in():
    cleared = []
    portal = PlaywrightPortal()
    portal._context = type('Ctx', (), {'clear_cookies': lambda *a: cleared.append(True)})()
    portal._page = _LoginPage('https://ais.usvisa-info.com/es-mx/niv/groups', email=0)
    portal._bot = AISBrowser(_FillPage(), '123456')
    assert portal.open_login() is True
    assert cleared == []
    assert portal._bot.page.commits == 0


def test_login_button_waits_until_the_form_is_complete():
    page = _FillPage(ready=False)
    AISBrowser(page, '123456').open_login('a@b.c', 'secret')
    assert page.fills == ['scroll', '#user_email']
    assert 'label' not in page.fills
    assert 'input[name="commit"]' not in page.fills


def test_open_login_logs_when_the_signin_notice_stays_up(capsys):
    page = _FillPage(stuck=True, hide_fails=True)
    assert AISBrowser(page, '123456').open_login('a@b.c', 'secret') is False
    assert 'El aviso de inicio no se ocultó: TimeoutError: still visible' in capsys.readouterr().err


def test_login_clicks_ok_and_does_not_submit_again():
    page = _FillPage(stuck=True)
    AISBrowser(page, '123456').open_login('a@b.c', 'secret')
    assert page.commits == 1
    assert page.fills.count('input[name="commit"]') == 1
    assert 'OK' in page.fills
    assert page.dialog is False
    assert page.gone.endswith('/users/sign_in')
    assert 'label' not in ''.join(page.fills)


def test_login_stops_when_the_account_is_locked():
    page = _FillPage()
    page.notice = 'Your account is locked until 06 November, 2026, 11:57:41 CST.'
    AISBrowser(page, '123456').open_login('a@b.c', 'secret')
    assert page.commits == 0
    assert AISBrowser(page, '123456').account_locked() is True


def test_account_locked_detects_spanish_notice():
    page = _FillPage()
    page.notice = 'Tu cuenta ha sido bloqueada hasta el 06 de noviembre.'
    assert AISBrowser(page, '123456').account_locked() is True


def test_account_locked_returns_false_when_the_page_cannot_be_read():
    class Boom:
        def locator(self, selector):
            raise RuntimeError('dom')

    assert AISBrowser(Boom(), '123456').account_locked() is False


def test_open_login_returns_false_when_the_page_state_cannot_be_read():
    page = _FillPage()
    bot = AISBrowser(page, '123456')

    def boom():
        raise RuntimeError('dom')

    bot._wall_up = boom
    assert bot.open_login('a@b.c', 'secret') is False
    assert page.commits == 0


def test_closes_extra_privacy_tab():
    page = _FillPage(stuck=True)
    extra = type('Tab', (), {'closed': False})()
    extra.close = lambda: setattr(extra, 'closed', True)
    page.context = type('Ctx', (), {'pages': [page, extra]})()
    AISBrowser(page, '123456').open_login('a@b.c', 'secret')
    assert extra.closed is True


def test_opens_the_date_field_when_there_is_no_calendar_link():
    class Page:
        def __init__(self):
            self.clicks = []

        def locator(self, selector):
            page = self

            class Loc:
                def count(self):
                    if 'href="#select"' in selector or selector.startswith('label'):
                        return 0
                    return 1

                def click(self):
                    page.clicks.append(selector)

                def wait_for(self, state=None, timeout=None):
                    return None

                def filter(self, has_text=None):
                    return self

                @property
                def first(self):
                    return self

            return Loc()

        def wait_for_timeout(self, ms):
            return None

    page = Page()
    AISBrowser(page, '123456')._open_datepicker()
    assert page.clicks == ['#appointments_consulate_appointment_date']


def test_opens_datepicker_from_date_label():
    class Page:
        def __init__(self):
            self.clicks = []

        def locator(self, selector):
            page = self

            class Loc:
                def count(self):
                    return 0 if 'href="#select"' in selector else 1

                def click(self):
                    page.clicks.append(selector)

                def wait_for(self, state=None, timeout=None):
                    return None

                def filter(self, has_text=None):
                    return self

                @property
                def first(self):
                    return self

            return Loc()

        def wait_for_timeout(self, ms):
            return None

    page = Page()
    AISBrowser(page, '123456')._open_datepicker()
    assert page.clicks[0] == 'label[for="appointments_consulate_appointment_date"]'


def test_open_datepicker_fails_when_no_control_is_there():
    class Page:
        def locator(self, selector):
            class Loc:
                def count(self):
                    return 0

                def click(self):
                    raise AssertionError(selector)

                def filter(self, has_text=None):
                    return self

                @property
                def first(self):
                    return self

            return Loc()

        def wait_for_timeout(self, ms):
            return None

    with pytest.raises(PortalChanged, match='datepicker'):
        AISBrowser(Page(), '123456')._open_datepicker()


def test_open_datepicker_fails_when_the_click_misses():
    class Page:
        def locator(self, selector):
            class Loc:
                def count(self):
                    return 1

                def click(self):
                    raise RuntimeError('detached')

                def wait_for(self, state=None, timeout=None):
                    return None

                def filter(self, has_text=None):
                    return self

                def evaluate(self, script):
                    return None

                @property
                def first(self):
                    return self

            return Loc()

        def wait_for_timeout(self, ms):
            return None

    with pytest.raises(PortalChanged, match='datepicker'):
        AISBrowser(Page(), '123456')._open_datepicker()


class _LocationPage:
    def __init__(self, enabled=True, explode=False):
        self.selected = None
        self.enabled = enabled
        self.explode = explode
        self.waits = 0

    def locator(self, selector):
        page = self

        class Loc:
            def select_option(self, value):
                if page.explode:
                    raise RuntimeError('missing')
                page.selected = value

            def count(self):
                return 1

            def wait_for(self, state=None, timeout=None):
                return None

            def is_disabled(self):
                return not page.enabled

            def get_attribute(self, name):
                return None if page.enabled else 'disabled'

            @property
            def first(self):
                return self

        return Loc()

    def wait_for_timeout(self, ms):
        self.waits += 1


def test_select_location_waits_for_enabled_date_field():
    page = _LocationPage(enabled=True)
    consulate, asc = AISBrowser(page, '123456').select_location('Tijuana')
    assert page.selected == '74'
    assert (consulate, asc) == ('74', '88')
    assert page.waits == 1


def test_select_location_stops_when_date_stays_disabled():
    page = _LocationPage(enabled=False)
    with pytest.raises(PortalChanged, match='date field'):
        AISBrowser(page, '123456').select_location('Tijuana')
    assert page.selected == '74'
    assert page.waits == 20


def test_select_location_reports_a_missing_facility():
    page = _LocationPage(explode=True)
    with pytest.raises(PortalChanged, match='location'):
        AISBrowser(page, '123456').select_location('Tijuana')


class _SlotPage:
    def __init__(self, asc_enabled=True, times=('08:00',), fail=None):
        self.actions = []
        self.asc_enabled = asc_enabled
        self.times = times
        self.fail = fail
        self.selected = {}

    def locator(self, selector):
        page = self

        class Loc:
            def count(self):
                if selector == 'option':
                    return len(page.times)
                return 1

            def click(self, **_kwargs):
                page.actions.append(selector)

            def wait_for(self, state=None, timeout=None):
                return None

            def is_disabled(self):
                if 'asc' in selector:
                    return not page.asc_enabled
                return False

            def get_attribute(self, name):
                if selector == 'option':
                    return page.times[0]
                return None

            def select_option(self, value):
                if page.fail == selector:
                    raise RuntimeError('gone')
                page.selected[selector] = value
                page.actions.append(selector)

            def locator(self, inner):
                return page.locator(inner)

            def nth(self, index):
                class Opt:
                    def get_attribute(self, name):
                        return page.times[index]
                return Opt()

            def filter(self, has_text=None):
                return self

            def evaluate(self, script):
                page.actions.append('scroll')

            @property
            def first(self):
                return self

        return Loc()

    def wait_for_timeout(self, ms):
        return None

    def wait_for_load_state(self, state):
        return None


def test_complete_in_range_picks_time_asc_and_submit(monkeypatch):
    page = _SlotPage()
    bot = AISBrowser(page, '123456')
    monkeypatch.setattr(bot, 'select_location', lambda loc: ('65', '76'))
    monkeypatch.setattr(bot, 'pick_day_in_range', lambda *a, **k: [date(2026, 12, 1)])
    days = bot.complete_in_range('Ciudad Juarez', date(2026, 11, 1), date(2026, 12, 31))
    assert days == [date(2026, 12, 1)]
    assert page.selected['#appointments_consulate_appointment_time'] == '08:00'
    assert page.selected['#appointments_asc_appointment_facility_id'] == '76'
    assert '#appointments_submit' in page.actions


def test_complete_in_range_reports_a_missing_time(monkeypatch):
    page = _SlotPage(fail='#appointments_consulate_appointment_time')
    bot = AISBrowser(page, '123456')
    monkeypatch.setattr(bot, 'select_location', lambda loc: ('65', '76'))
    monkeypatch.setattr(bot, 'pick_day_in_range', lambda *a, **k: [date(2026, 12, 1)])
    with pytest.raises(PortalChanged, match='time'):
        bot.complete_in_range('Ciudad Juarez', date(2026, 11, 1), date(2026, 12, 31))
    assert '#appointments_submit' not in page.actions


def test_complete_in_range_rejects_an_inverted_window(monkeypatch):
    page = _SlotPage()
    bot = AISBrowser(page, '123456')
    called = []
    monkeypatch.setattr(bot, 'select_location', lambda loc: called.append(loc))
    with pytest.raises(ValueError):
        bot.complete_in_range('Ciudad Juarez', date(2026, 12, 31), date(2026, 11, 1))
    assert called == []


def test_complete_in_range_skips_disabled_asc_and_stops_without_days(monkeypatch, capsys):
    page = _SlotPage(asc_enabled=False)
    bot = AISBrowser(page, '123456')
    monkeypatch.setattr(bot, 'select_location', lambda loc: ('65', '76'))
    monkeypatch.setattr(bot, 'pick_day_in_range', lambda *a, **k: [])
    assert bot.complete_in_range('Ciudad Juarez', date(2026, 11, 1), date(2026, 12, 31)) == []
    assert 'No hay fechas en el rango.' in capsys.readouterr().err
    assert '#appointments_submit' not in page.actions
    assert '#appointments_asc_appointment_facility_id' not in page.selected


def test_complete_in_range_wraps_unexpected_page_errors(monkeypatch):
    page = _SlotPage()
    bot = AISBrowser(page, '123456')

    def boom(_location):
        raise RuntimeError('dom')

    monkeypatch.setattr(bot, 'select_location', boom)
    with pytest.raises(PortalChanged, match='schedule'):
        bot.complete_in_range('Ciudad Juarez', date(2026, 11, 1), date(2026, 12, 31))
    assert '#appointments_submit' not in page.actions


class _CapBot:
    def open_schedule(self):
        return None

    def select_location(self, location):
        return None

    def complete_in_range(self, location, earliest, latest, current=None):
        return []

    def visible_consulate_days(self):
        return []


def test_load_env_fills_missing_keys(tmp_path, monkeypatch):
    monkeypatch.delenv('VISA_EMAIL', raising=False)
    monkeypatch.delenv('VISA_PASSWORD', raising=False)
    monkeypatch.setenv('KEEP_ME', '1')
    env = tmp_path / '.env'
    env.write_text('VISA_EMAIL=a@b.c\nVISA_PASSWORD=secret\nKEEP_ME=no\n# skip\n', encoding='utf-8')
    load_env(env)
    assert os.environ['VISA_EMAIL'] == 'a@b.c'
    assert os.environ['VISA_PASSWORD'] == 'secret'
    assert os.environ['KEEP_ME'] == '1'


def test_sixth_read_stops():
    portal = PlaywrightPortal()
    portal._bot = _CapBot()
    for _ in range(MAX_READS):
        portal.read_visible_days('Monterrey')
    with pytest.raises(PortalReadError, match='tope de 5'):
        portal.read_visible_days('Monterrey')
    assert QUERY_CAP.startswith('Se llegó al tope')
