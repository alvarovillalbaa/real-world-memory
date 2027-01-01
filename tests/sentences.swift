// Probe installed sentence embeddings only. No asset requests or model files.
import Foundation
import NaturalLanguage

struct Batch: Decodable {
    let records: [String]
    let queries: [String]
}
struct Embeddings: Encodable {
    let provider = "apple-natural-language"
    let model: String
    let dimensions: Int
    let vectors: [[Double]]
    let buildMs: Double
    let queryMs: [[Double]]
}

func elapsed(_ start: UInt64) -> Double {
    Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6
}

func evaluate(_ language: NLLanguage, _ batch: Batch) -> Embeddings? {
    guard let model = NLEmbedding.sentenceEmbedding(for: language) else { return nil }
    var vectors = [[Double]]()
    var times = [[Double]]()
    func vector(_ text: String) -> [Double]? {
        guard let v = model.vector(for: text), v.count == model.dimension,
              v.allSatisfy(\.isFinite), v.contains(where: { $0 != 0 }) else { return nil }
        return v
    }
    let start = DispatchTime.now().uptimeNanoseconds
    for text in batch.records {
        guard let v = vector(text) else { return nil }
        vectors.append(v)
    }
    let build = elapsed(start)
    // Keep a single copy per input. Time repeated warm inference independently.
    for text in batch.queries {
        guard let v = vector(text) else { return nil }
        vectors.append(v)
    }
    for _ in 0..<5 {
        var pass = [Double]()
        for text in batch.queries {
            let at = DispatchTime.now().uptimeNanoseconds
            guard vector(text) != nil else { return nil }
            pass.append(elapsed(at))
        }
        times.append(pass)
    }
    return Embeddings(model: "apple-\(language.rawValue)-\(model.revision)",
                      dimensions: model.dimension, vectors: vectors, buildMs: build, queryMs: times)
}

let input = try JSONDecoder().decode(Batch.self, from: FileHandle.standardInput.readDataToEndOfFile())
let results = [NLLanguage.spanish, .english, .portuguese].compactMap { evaluate($0, input) }
FileHandle.standardOutput.write(try JSONEncoder().encode(results))
