// @pdf-lib/fontkit cắt phông thành tập con mà không đệm cho chẵn byte, nên với phông như Carlito
// (thay cho Calibri) bảng vị trí bị lệch và nhiều chữ biến mất trong PDF. Đệm mỗi chữ cho đủ 4 byte.
export default {
  name: 'fontkit-pad-glyphs', enforce: 'pre',
  transform(code, id) {
    if (!/@pdf-lib[\\/]fontkit/.test(id)) return null;
    const re = /this\.glyf\.push\(buffer\);\s*this\.loca\.offsets\.push\(this\.offset\);/;
    if (!re.test(code)) throw new Error('Không thấy chỗ cần vá trong fontkit: ' + id);
    return code.replace(re, 'if (buffer.length % 4) { var padded = new Uint8Array(buffer.length + 4 - buffer.length % 4); padded.set(buffer); buffer = buffer_1.from(padded.buffer); }\n    this.glyf.push(buffer); this.loca.offsets.push(this.offset);');
  },
};
