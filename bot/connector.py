"""AIS browser workflow based on inspected legacy UI selectors.
No undocumented HTTP endpoints, CAPTCHA bypass, or stealth techniques.
Selectors require validation against the current live portal.
"""
from dataclasses import dataclass
from datetime import date
from typing import Optional
from urllib.parse import quote
import re
import sys

BASE = 'https://ais.usvisa-info.com/es-mx/niv'
TYPE_DELAY_MS = 110
STEP_DELAY_MS = 800
FACILITIES = {
    'Ciudad Juarez': ('65', '76'), 'Guadalajara': ('66', '77'),
    'Hermosillo': ('67', '78'), 'Matamoros': ('68', '79'),
    'Merida': ('69', '81'), 'Mexico City': ('70', '82'),
    'Monterrey': ('71', '83'), 'Nogales': ('72', '84'),
    'Nuevo Laredo': ('73', '85'), 'Tijuana': ('74', '88'),
}

@dataclass(frozen=True)
class Appointment:
    consulate_date: date
    consulate_time: str
    asc_date: date
    asc_time: str
    consulate: str


def eligible(slot: Appointment, current: Optional[date], earliest: date, latest: date) -> bool:
    in_window = earliest <= slot.consulate_date <= latest and slot.asc_date <= slot.consulate_date
    if current is None:
        return in_window
    return in_window and slot.consulate_date < current


class PortalChanged(RuntimeError):
    pass


_SCHEDULE_OPTION = re.compile(r'programe la cita|reprogramar cita', re.I)


def calendar_step(shown, latest):
    return 'prev' if shown > latest else 'next'


def in_window(day, earliest, latest, current):
    if not earliest <= day <= latest:
        return False
    return current is None or day < current


class AISBrowser:
    def __init__(self, page, schedule_id: str):
        if not re.fullmatch(r'\d+', schedule_id):
            raise ValueError('schedule_id must contain digits only')
        self.page = page
        self.schedule_id = schedule_id

    def open_login(self, email='', password=''):
        """True only after the portal leaves the sign-in page.

        Returns False and writes the failure to stderr. Does not re-raise.
        """
        try:
            self.page.goto(BASE + '/users/sign_in', wait_until='domcontentloaded')
            token = self.page.locator('input[name="authenticity_token"], meta[name="csrf-token"]')
            token.first.wait_for(state='attached')
            if not token.count():
                return False
            if not self._fill_login(email, password) or not self._click_enter():
                return False
            if self._wall_up():
                try:
                    self._dismiss_signin_wall()
                except Exception as exc:
                    print(f'Inicio de sesión fallido: {type(exc).__name__}: {exc}', file=sys.stderr)
                    return False
            return self._login_landed()
        except Exception as exc:
            print(f'Inicio de sesión fallido: {type(exc).__name__}: {exc}', file=sys.stderr)
            return False

    def _login_landed(self):
        try:
            if self.account_locked() or self._wall_up():
                return False
            url = (self.page.url or '').split('?', 1)[0]
        except Exception:
            return False
        return 'sign_in' not in url and ('/groups' in url or '/schedule' in url)

    def _fill_login(self, email, password):
        if not email or not password or self.account_locked() or self._wall_up():
            return False
        form = self.page.locator('#user_email')
        try:
            if not form.count():
                return False
            self.page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
            form.scroll_into_view_if_needed()
            form.wait_for(state='visible')
        except Exception:
            return False
        if not self._type_slowly(form, email):
            return False
        password_box = self.page.locator('#user_password')
        if not self._type_slowly(password_box, password):
            return False
        return self._tick_policy()

    def _click_enter(self):
        if self._wall_up() or self.account_locked():
            return False
        button = self.page.locator('input[name="commit"]')
        try:
            if not button.count():
                return False
            target = button.first
            expect = getattr(self.page, 'expect_navigation', None)
            if expect is None:
                target.click()
                try:
                    self.page.wait_for_load_state('domcontentloaded')
                except Exception:
                    pass
            else:
                try:
                    with expect(timeout=15000):
                        target.click()
                except Exception:
                    try:
                        self.page.wait_for_load_state('domcontentloaded')
                    except Exception:
                        pass
        except Exception:
            return False
        return True

    def _close_extra_pages(self):
        context = getattr(self.page, 'context', None)
        if context is None:
            return
        for extra in list(context.pages):
            if extra is not self.page:
                try:
                    extra.close()
                except Exception:
                    pass

    def _ok_button(self):
        return self.page.locator('.swal2-confirm')

    def _wall_up(self):
        return bool(self.page.locator('.swal2-container, .swal2-confirm').count())

    def account_locked(self):
        try:
            notice = self.page.locator('body')
            if not notice.count():
                return False
            text = notice.first.inner_text() or ''
        except Exception:
            return False
        return bool(re.search(r'account is locked|cuenta.{0,40}bloquead[oa]', text, re.I))

    def _dismiss_signin_wall(self):
        self._close_extra_pages()
        ok = self._ok_button()
        try:
            ok.first.wait_for(state='visible', timeout=6000)
            ok.first.click()
        except Exception as exc:
            print(f'Inicio de sesión fallido: {type(exc).__name__}: {exc}', file=sys.stderr)
            return False
        self.page.wait_for_timeout(STEP_DELAY_MS)
        try:
            ok.first.wait_for(state='hidden', timeout=4000)
        except Exception as exc:
            print(f'El aviso de inicio no se ocultó: {type(exc).__name__}: {exc}', file=sys.stderr)
        return True

    def _tick_policy(self):
        try:
            box = self.page.locator('#policy_confirmed')
            if box.count() and box.is_checked():
                return True
            helper = self.page.locator('.iCheck-helper, .icheckbox')
            if helper.count():
                helper.first.click()
            elif box.count():
                box.check()
            else:
                return False
            self.page.wait_for_timeout(STEP_DELAY_MS)
            return bool(box.count() and box.is_checked())
        except Exception:
            return False

    def _type_slowly(self, field, text):
        try:
            field.click()
            field.fill('')
            field.press_sequentially(text, delay=TYPE_DELAY_MS)
        except Exception:
            return False
        self.page.wait_for_timeout(STEP_DELAY_MS)
        for _ in range(10):
            try:
                if field.input_value() == text:
                    return True
            except Exception:
                return False
            self.page.wait_for_timeout(STEP_DELAY_MS)
        return False

    def open_schedule(self):
        url = (self.page.url or '').split('?', 1)[0]
        if 'sign_in' in url or self._wall_up():
            raise PortalChanged('not signed in')
        form = self.page.locator('#appointments_consulate_appointment_facility_id')
        green = self.page.locator('a.button, button').filter(has_text=_SCHEDULE_OPTION)
        try:
            for _ in range(4):
                if form.count():
                    break
                if green.count():
                    green.first.click()
                elif hasattr(self.page, 'get_by_text') and self.page.get_by_text(_SCHEDULE_OPTION).count():
                    self.page.get_by_text(_SCHEDULE_OPTION).first.click()
                else:
                    break
                self.page.wait_for_load_state('domcontentloaded')
            if not form.count():
                url = (self.page.url or '').split('?', 1)[0]
                if '/groups' not in url and '/schedule' not in url:
                    raise PortalChanged('not signed in')
                self.page.goto(f'{BASE}/schedule/{quote(self.schedule_id)}/appointment', wait_until='domcontentloaded')
            form.wait_for(timeout=20000)
        except PortalChanged:
            raise
        except Exception as exc:
            raise PortalChanged('not signed in') from exc

    def select_location(self, location: str):
        if location not in FACILITIES:
            raise ValueError('Unknown location')
        consulate, asc = FACILITIES[location]
        facility = self.page.locator('#appointments_consulate_appointment_facility_id')
        self._see(facility)
        try:
            facility.select_option(consulate)
        except Exception as exc:
            raise PortalChanged('location') from exc
        self._wait_date_enabled()
        return consulate, asc

    def complete_in_range(self, location, earliest, latest, current=None):
        """Submit the first open day inside the saved window.

        ValueError if earliest or latest is not a date, or earliest is after latest.
        Returns [] and writes to stderr when no day is open; the form is not submitted.
        PortalChanged when the portal page does not match.
        """
        if not isinstance(earliest, date) or not isinstance(latest, date) or earliest > latest:
            raise ValueError('earliest must be a date on or before latest')
        try:
            self.select_location(location)
            days = self.pick_day_in_range(earliest, latest, current)
            if not days:
                print('No hay fechas en el rango.', file=sys.stderr)
                return []
            self._pick_first_time()
            self._select_asc_if_needed(location)
            self._click_schedule()
            return days
        except (PortalChanged, ValueError):
            raise
        except Exception as exc:
            raise PortalChanged('schedule') from exc

    def _see(self, loc):
        target = loc.first if hasattr(loc, 'first') else loc
        try:
            target.evaluate("el => el.scrollIntoView({behavior: 'smooth', block: 'center'})")
        except Exception:
            try:
                target.scroll_into_view_if_needed()
            except Exception:
                pass
        self.page.wait_for_timeout(STEP_DELAY_MS)

    def _wait_date_enabled(self):
        self._wait_enabled(self.page.locator('#appointments_consulate_appointment_date'), 'date field')

    def _wait_enabled(self, field, name):
        try:
            present = field.count()
        except Exception as exc:
            raise PortalChanged(name) from exc
        if not present:
            raise PortalChanged(name)
        try:
            field.wait_for(state='visible')
        except Exception:
            pass
        for _ in range(19):
            if not self._date_blocked(field):
                return
            self.page.wait_for_timeout(STEP_DELAY_MS)
        raise PortalChanged(name)

    def _date_blocked(self, field):
        probe = getattr(field, 'is_disabled', None)
        if probe is not None:
            try:
                return bool(probe())
            except Exception:
                return True
        return field.get_attribute('disabled') is not None

    def visible_consulate_days(self) -> list[date]:
        """Read only days visible in the official datepicker; no private endpoints."""
        self._open_datepicker()
        return self._open_days()

    def pick_day_in_range(self, earliest, latest, current=None):
        """Click the earliest open day in the saved window."""
        self._open_datepicker()
        for _ in range(24):
            shown = self._shown_month()
            if shown is None or calendar_step(shown, latest) == 'next':
                break
            if not self._step('prev'):
                break
        found = []
        for _ in range(24):
            hits = [day for day in self._open_days() if in_window(day, earliest, latest, current)]
            if hits:
                target = min(hits)
                self._click_open_day(target)
                return sorted(set(found + hits))
            if not self._step('next'):
                break
        return []

    def _open_datepicker(self):
        try:
            label = self.page.locator('label[for="appointments_consulate_appointment_date"]')
            if not label.count():
                label = self.page.locator('label').filter(has_text=re.compile(r'Fecha de la cita', re.I))
            trigger = self.page.locator('#appointments_consulate_appointment_date_input a[href="#select"]')
            field = self.page.locator('#appointments_consulate_appointment_date')
            if label.count():
                self._see(label)
                label.first.click()
            elif trigger.count():
                self._see(trigger)
                trigger.click()
            elif field.count():
                self._see(field)
                field.click()
            else:
                wrap = self.page.locator('#appointments_consulate_appointment_date_input')
                if not wrap.count():
                    raise PortalChanged('datepicker')
                self._see(wrap)
                wrap.click()
            calendar = self.page.locator('#ui-datepicker-div')
            calendar.first.wait_for(state='visible', timeout=15000)
        except PortalChanged:
            raise
        except Exception as exc:
            raise PortalChanged('datepicker') from exc

    def _pick_first_time(self):
        box = self.page.locator('#appointments_consulate_appointment_time')
        self._see(box)
        self._wait_enabled(box, 'time')
        try:
            options = box.locator('option')
            for i in range(options.count()):
                value = options.nth(i).get_attribute('value')
                if value:
                    box.select_option(value)
                    self.page.wait_for_timeout(STEP_DELAY_MS)
                    return
        except PortalChanged:
            raise
        except Exception as exc:
            raise PortalChanged('time') from exc
        raise PortalChanged('time')

    def _select_asc_if_needed(self, location):
        _, asc = FACILITIES[location]
        box = self.page.locator('#appointments_asc_appointment_facility_id')
        if not box.count() or self._date_blocked(box):
            return
        self._see(box)
        try:
            box.select_option(asc)
        except Exception as exc:
            raise PortalChanged('asc') from exc
        self.page.wait_for_timeout(STEP_DELAY_MS)

    def _click_schedule(self):
        button = self.page.locator('#appointments_submit')
        if not button.count():
            button = self.page.locator('input[type="submit"], button').filter(has_text=re.compile(r'programe', re.I))
        self._see(button)
        self._wait_enabled(button, 'submit')
        try:
            button.first.click()
            try:
                self.page.wait_for_load_state('domcontentloaded')
            except Exception:
                pass
        except Exception as exc:
            raise PortalChanged('submit') from exc

    def _open_days(self):
        days = self.page.locator('#ui-datepicker-div td[data-handler="selectDay"]')
        output = set()
        try:
            total = days.count()
        except Exception as exc:
            raise PortalChanged('datepicker') from exc
        for i in range(total):
            cell = days.nth(i)
            try:
                month = cell.get_attribute('data-month')
                year = cell.get_attribute('data-year')
                day_text = cell.locator('a').first.text_content() if cell.locator('a').count() else None
            except Exception:
                continue
            if month is not None and year and day_text and day_text.strip().isdigit():
                output.add(date(int(year), int(month) + 1, int(day_text.strip())))
        return sorted(output)

    def _shown_month(self):
        cell = self.page.locator('#ui-datepicker-div td[data-year]').first
        if not cell.count():
            return None
        try:
            year = cell.get_attribute('data-year')
            month = cell.get_attribute('data-month')
        except Exception:
            return None
        if year is None or month is None:
            return None
        return date(int(year), int(month) + 1, 1)

    def _step(self, direction):
        button = self.page.locator(f'#ui-datepicker-div a[data-handler="{direction}"]')
        if not button.count():
            return False
        try:
            button.first.click()
        except Exception:
            return False
        return True

    def _click_open_day(self, day):
        cell = self.page.locator(
            f'#ui-datepicker-div td[data-handler="selectDay"][data-month="{day.month - 1}"][data-year="{day.year}"] a'
        ).filter(has_text=re.compile(rf'^\s*{day.day}\s*$'))
        if not cell.count():
            raise PortalChanged('Date not found within allowed calendar navigation')
        try:
            cell.first.click()
        except Exception as exc:
            raise PortalChanged('Date not found within allowed calendar navigation') from exc

    def choose_calendar_date(self, field_id: str, desired: date, max_month_moves=24):
        try:
            self.page.locator(f'#{field_id}_input a[href="#select"]').click()
            for _ in range(max_month_moves + 1):
                cell = self.page.locator(
                    f'#ui-datepicker-div td[data-handler="selectDay"][data-month="{desired.month-1}"][data-year="{desired.year}"] a'
                ).filter(has_text=re.compile(rf'^\s*{desired.day}\s*$'))
                if cell.count():
                    cell.first.click()
                    return
                next_button = self.page.locator('#ui-datepicker-div a[data-handler="next"]')
                if not next_button.count():
                    raise PortalChanged('Desired date not visible; calendar navigation unavailable')
                next_button.first.click()
        except PortalChanged:
            raise
        except Exception as exc:
            raise PortalChanged('Desired date not visible; calendar navigation unavailable') from exc
        raise PortalChanged('Date not found within allowed calendar navigation')

    def select_appointment(self, appointment: Appointment):
        consulate_id, asc_id = FACILITIES[appointment.consulate]
        try:
            self.page.locator('#appointments_consulate_appointment_facility_id').select_option(consulate_id)
            self.choose_calendar_date('appointments_consulate_appointment_date', appointment.consulate_date)
            self.page.locator('#appointments_consulate_appointment_time').select_option(appointment.consulate_time)
            self.page.locator('#appointments_asc_appointment_facility_id').select_option(asc_id)
            self.choose_calendar_date('appointments_asc_appointment_date', appointment.asc_date)
            self.page.locator('#appointments_asc_appointment_time').select_option(appointment.asc_time)
        except PortalChanged:
            raise
        except Exception as exc:
            raise PortalChanged('appointment') from exc

    def submit_and_verify(self, appointment: Appointment, authorized: bool = False) -> dict:
        if not authorized:
            raise PermissionError('Explicit authorization required for automatic submission')
        button = self.page.locator('#appointments_submit')
        if not button.is_enabled():
            raise PortalChanged('Submit button disabled; do not override portal controls')
        try:
            button.click()
            self.page.wait_for_load_state('domcontentloaded')
            text = self.page.locator('body').inner_text()
        except Exception as exc:
            raise PortalChanged('submit') from exc
        # Conservative verification: date AND explicit confirmation reference required.
        match = re.search(r'(?:confirmation|confirmaci[oó]n)\s*(?:number|n[uú]mero|#|:)?\s*[:#-]?\s*([A-Z0-9-]{6,})', text, re.I)
        confirmed = bool(match and appointment.consulate_date.isoformat() in text)
        return {'confirmed': confirmed, 'reference': match.group(1) if confirmed else None,
                'status': 'confirmed' if confirmed else 'requires_manual_verification'}
