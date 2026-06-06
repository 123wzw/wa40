const crypto = require('crypto');

class BloomFilter {
  constructor(size = 10000, numHashes = 5) {
    this.size = size;
    this.numHashes = numHashes;
    this.bitArray = new Array(size).fill(0);
  }

  _hash(item, seed) {
    const hash = crypto.createHash('sha256');
    hash.update(seed.toString() + item.toString());
    const hex = hash.digest('hex');
    return parseInt(hex.substr(0, 16), 16) % this.size;
  }

  add(item) {
    for (let i = 0; i < this.numHashes; i++) {
      const position = this._hash(item, i);
      this.bitArray[position] = 1;
    }
  }

  contains(item) {
    for (let i = 0; i < this.numHashes; i++) {
      const position = this._hash(item, i);
      if (this.bitArray[position] === 0) {
        return false;
      }
    }
    return true;
  }

  getBitArray() {
    return [...this.bitArray];
  }

  static fromBitArray(bitArray, numHashes = 5) {
    const bf = new BloomFilter(bitArray.length, numHashes);
    bf.bitArray = [...bitArray];
    return bf;
  }
}

class PSIProtocol {
  static generateBloomFilter(ids, size = 10000, numHashes = 5) {
    const bf = new BloomFilter(size, numHashes);
    ids.forEach(id => bf.add(id));
    return bf;
  }

  static computeIntersection(senderIds, receiverBloomFilter) {
    const bf = BloomFilter.fromBitArray(
      receiverBloomFilter.bitArray,
      receiverBloomFilter.numHashes
    );
    const intersection = [];
    senderIds.forEach(id => {
      if (bf.contains(id)) {
        intersection.push(id);
      }
    });
    return intersection;
  }

  static hashId(id, salt = '') {
    const hash = crypto.createHash('sha256');
    hash.update(salt + id.toString());
    return hash.digest('hex');
  }
}

module.exports = { BloomFilter, PSIProtocol };
