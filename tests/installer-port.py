"""Exercise port selection without installing or changing any system files."""
import os
from pathlib import Path
import pty
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]


class PortSelection(unittest.TestCase):
    def select(self, value=None):
        env = os.environ.copy()
        env.pop('PORT', None)
        if value is not None:
            env['PORT'] = value
        return subprocess.run(
            ['bash', '-c', 'source ./installer-port.sh; choose_panel_port || exit 1; echo "$PANEL_PORT"'],
            cwd=ROOT, env=env, input='', text=True, capture_output=True,
        )

    def test_default_without_terminal(self):
        result = self.select()
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout.strip(), '1991')

    def test_explicit_port_and_decimal_normalization(self):
        result = self.select('01991')
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout.strip(), '1991')

    def test_reject_reserved_malformed_and_overflow(self):
        for value in ['443', '22', '18081', '0', '65536', '999999999999999999999', 'oops']:
            with self.subTest(value=value):
                self.assertNotEqual(self.select(value).returncode, 0)

    def test_interactive_retry(self):
        master, slave = pty.openpty()
        env = os.environ.copy()
        env.pop('PORT', None)
        try:
            proc = subprocess.Popen(
                ['bash', '-c', 'source ./installer-port.sh; choose_panel_port || exit 1; echo "SELECTED=$PANEL_PORT"'],
                cwd=ROOT, env=env, stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            )
            os.write(master, b'443\n2500\n')
            out, err = proc.communicate(timeout=5)
            self.assertEqual(proc.returncode, 0)
            self.assertIn('SELECTED=2500', out)
            self.assertIn('Port tidak valid', err)
        finally:
            os.close(master)
            os.close(slave)


if __name__ == '__main__':
    unittest.main()
