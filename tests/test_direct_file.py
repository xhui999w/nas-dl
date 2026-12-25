import io
import socket
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from server.direct_file import download, public_target


class DirectFileTests(unittest.TestCase):
    def test_public_target_pins_ipv4_and_rejects_mixed_private_dns(self):
        public = (socket.AF_INET, socket.SOCK_STREAM, 0, '', ('93.184.216.34', 443))
        private = (socket.AF_INET, socket.SOCK_STREAM, 0, '', ('192.168.1.1', 443))
        with patch('socket.getaddrinfo', return_value=[public]):
            self.assertEqual(public_target('https://example.com/a.pdf')[-1], '93.184.216.34')
        with patch('socket.getaddrinfo', return_value=[public, private]):
            with self.assertRaisesRegex(ValueError, '非公开'):
                public_target('https://example.com/a.pdf')

    def test_complete_document_is_saved_and_html_substitution_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp)
            response = Mock(status=200)
            response.read1 = io.BytesIO(b'%PDF-1.7\n').read1
            headers = {'Content-Type': 'application/pdf', 'Content-Length': '9'}
            response.getheader.side_effect = lambda name, default=None: headers.get(name, default)
            with patch('server.direct_file.request_file', return_value=(Mock(), response)):
                download('https://example.com/get', target, 'a' * 32, 'document', 100)
                self.assertEqual((target / 'get [aaaaaaaa].pdf').read_bytes(), b'%PDF-1.7\n')
                headers['Content-Type'] = 'text/html'
                with self.assertRaisesRegex(ValueError, '原文件'):
                    download('https://example.com/login.pdf', target, 'b' * 32, 'document', 100)
            self.assertEqual(len(list(target.iterdir())), 1)
