#!/usr/bin/env python3
"""Gera um SWF base vazio (SWF 8, ActionScript 2, palco 1280x720, 30 qps) com um único DoAction
no quadro 1. O JPEXS FFDec depois troca esse DoAction pelo script de scripts/frame_1/DoAction.as.

    python make-base-swf.py base.swf

Não depende de nenhum binário de terceiros: o arquivo é montado byte a byte conforme a
especificação SWF (cabeçalho, FileAttributes, SetBackgroundColor, DoAction, ShowFrame, End).
"""
import struct
import sys

WIDTH, HEIGHT, FPS = 1280, 720, 30


def rect(xmin, xmax, ymin, ymax):
    # RECT: Nbits (5 bits) + quatro inteiros com sinal de Nbits, em twips (1 px = 20 twips).
    values = [v * 20 for v in (xmin, xmax, ymin, ymax)]
    nbits = max(v.bit_length() for v in values) + 1
    bits = format(nbits, '05b') + ''.join(format(v & ((1 << nbits) - 1), '0%db' % nbits) for v in values)
    bits += '0' * (-len(bits) % 8)
    return bytes(int(bits[i:i + 8], 2) for i in range(0, len(bits), 8))


def tag(code, body=b''):
    if len(body) < 0x3F:
        return struct.pack('<H', (code << 6) | len(body)) + body
    return struct.pack('<HI', (code << 6) | 0x3F, len(body)) + body


def build():
    body = rect(0, WIDTH, 0, HEIGHT) + struct.pack('<HH', FPS << 8, 1)
    body += tag(69, struct.pack('<I', 0))          # FileAttributes: AS2, sem metadados
    body += tag(9, bytes((0, 0, 0)))                # SetBackgroundColor (o jogo desenha transparente)
    body += tag(12, bytes((0x07, 0x00)))            # DoAction: stop(); fim
    body += tag(1)                                  # ShowFrame
    body += tag(0)                                  # End
    return b'FWS' + bytes((8,)) + struct.pack('<I', 8 + len(body)) + body


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('uso: python make-base-swf.py <saida.swf>')
    with open(sys.argv[1], 'wb') as out:
        out.write(build())
    print('SWF base gravado em', sys.argv[1])
