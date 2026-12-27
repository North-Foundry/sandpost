// Encode captured frames as an H.264 video with the encoder of macOS.
// Usage: encodeVideo <frames.tsv> <output.mp4> <width> <height> <bits per second>
// Each line of the frame list is "<second at which it appears>\t<image path>"; the last line has no path and ends the video.
import AVFoundation
import CoreGraphics
import ImageIO

let framesPerSecond = 30
let arguments = CommandLine.arguments
let width = Int(arguments[3])!, height = Int(arguments[4])!, bitRate = Int(arguments[5])!

var frames: [(second: Double, path: String)] = []
for line in try String(contentsOfFile: arguments[1], encoding: .utf8).split(separator: "\n") {
  let fields = line.split(separator: "\t", omittingEmptySubsequences: false)
  frames.append((Double(fields[0])!, String(fields[1])))
}
let duration = frames.removeLast().second

let output = URL(fileURLWithPath: arguments[2])
try? FileManager.default.removeItem(at: output)
let writer = try AVAssetWriter(outputURL: output, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264,
  AVVideoWidthKey: width,
  AVVideoHeightKey: height,
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
  ],
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: bitRate,
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    // The site jumps between chapters: a key frame every three seconds keeps that quick.
    AVVideoMaxKeyFrameIntervalKey: framesPerSecond * 3,
  ],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: width,
  kCVPixelBufferHeightKey as String: height,
])
writer.add(input)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

var current = 0
var decoded = -1
var image: CGImage!
for index in 0..<Int(duration * Double(framesPerSecond)) {
  autoreleasepool {
    let now = Double(index) / Double(framesPerSecond)
    while current + 1 < frames.count && frames[current + 1].second <= now { current += 1 }
    if current != decoded {
      let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: frames[current].path) as CFURL, nil)!
      image = CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)!
      decoded = current
    }
    while !input.isReadyForMoreMediaData { usleep(2000) }
    var buffer: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
    CVPixelBufferLockBaseAddress(buffer!, [])
    let context = CGContext(
      data: CVPixelBufferGetBaseAddress(buffer!), width: width, height: height, bitsPerComponent: 8,
      bytesPerRow: CVPixelBufferGetBytesPerRow(buffer!), space: CGColorSpace(name: CGColorSpace.sRGB)!,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    context.interpolationQuality = .high
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    CVPixelBufferUnlockBaseAddress(buffer!, [])
    adaptor.append(buffer!, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: CMTimeScale(framesPerSecond)))
  }
}

input.markAsFinished()
let finished = DispatchSemaphore(value: 0)
writer.finishWriting { finished.signal() }
finished.wait()
if writer.status != .completed { fatalError("The video was not written: \(String(describing: writer.error))") }
