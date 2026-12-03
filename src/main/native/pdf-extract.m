#import <Foundation/Foundation.h>
#import <PDFKit/PDFKit.h>
#import <Vision/Vision.h>

// Image-only (scanned) pages have no embedded text. Render the page and let
// Vision read it so the assistant can still answer questions about it.
static NSString *RecognizeTextInPage(PDFPage *page) {
    if (!page) return @"";

    NSImage *image = [page thumbnailOfSize:NSMakeSize(1400, 1400)
                                    forBox:kPDFDisplayBoxMediaBox];
    if (!image) return @"";

    CGImageRef cgImage = [image CGImageForProposedRect:NULL context:nil hints:nil];
    if (!cgImage) return @"";

    VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
    request.recognitionLevel = VNRequestTextRecognitionLevelFast;
    request.usesLanguageCorrection = YES;

    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:cgImage
                                                                           options:@{}];
    NSError *error = nil;
    if (![handler performRequests:@[request] error:&error]) {
        fprintf(stderr, "Vision OCR failed: %s\n", [[error localizedDescription] UTF8String]);
        return @"";
    }

    NSArray<VNRecognizedTextObservation *> *observations = request.results ?: @[];
    NSArray<VNRecognizedTextObservation *> *sorted =
        [observations sortedArrayUsingComparator:^NSComparisonResult(VNRecognizedTextObservation *a,
                                                                     VNRecognizedTextObservation *b) {
        CGRect ra = a.boundingBox;
        CGRect rb = b.boundingBox;
        // Vision's origin is bottom-left; read top-to-bottom, then left-to-right.
        if (fabs(ra.origin.y - rb.origin.y) > 0.02) {
            return ra.origin.y > rb.origin.y ? NSOrderedAscending : NSOrderedDescending;
        }
        if (ra.origin.x < rb.origin.x) return NSOrderedAscending;
        if (ra.origin.x > rb.origin.x) return NSOrderedDescending;
        return NSOrderedSame;
    }];

    NSMutableString *text = [NSMutableString string];
    for (VNRecognizedTextObservation *observation in sorted) {
        VNRecognizedText *candidate = [[observation topCandidates:1] firstObject];
        if (candidate.string.length == 0) continue;
        if (text.length > 0) [text appendString:@"\n"];
        [text appendString:candidate.string];
    }
    return text;
}

int main(int argc, const char * argv[]) {
    @autoreleasepool {
        if (argc < 2) {
            fprintf(stderr, "Usage: pdf-extract <pdf-path> [max-pages]\n");
            return 1;
        }

        NSString *filePath = [NSString stringWithUTF8String:argv[1]];
        NSUInteger maxPages = 0; // 0 means all
        if (argc >= 3) {
            maxPages = (NSUInteger)atoi(argv[2]);
        }

        NSFileManager *fm = [NSFileManager defaultManager];
        if (![fm fileExistsAtPath:filePath]) {
            NSDictionary *errDict = @{
                @"success": @NO,
                @"error": [NSString stringWithFormat:@"File does not exist: %@", filePath]
            };
            NSData *jsonData = [NSJSONSerialization dataWithJSONObject:errDict options:0 error:nil];
            printf("%s\n", (const char *)[jsonData bytes]);
            return 1;
        }

        NSURL *fileURL = [NSURL fileURLWithPath:filePath];
        PDFDocument *pdfDoc = [[PDFDocument alloc] initWithURL:fileURL];
        if (!pdfDoc) {
            NSDictionary *errDict = @{
                @"success": @NO,
                @"error": @"Unable to parse PDF document. It may be corrupt or encrypted."
            };
            NSData *jsonData = [NSJSONSerialization dataWithJSONObject:errDict options:0 error:nil];
            printf("%s\n", (const char *)[jsonData bytes]);
            return 1;
        }

        NSUInteger totalPages = [pdfDoc pageCount];
        NSUInteger pagesToProcess = totalPages;
        if (maxPages > 0 && maxPages < totalPages) {
            pagesToProcess = maxPages;
        }

        NSMutableArray *pagesArray = [NSMutableArray arrayWithCapacity:pagesToProcess];
        NSMutableString *fullText = [NSMutableString string];
        NSUInteger totalCharacters = 0;
        BOOL usedOCR = NO;

        for (NSUInteger i = 0; i < pagesToProcess; i++) {
            @autoreleasepool {
                PDFPage *page = [pdfDoc pageAtIndex:i];
                NSString *pageStr = [page string] ?: @"";

                // Trim excessive blank lines
                NSString *cleanPageStr = [pageStr stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
                BOOL pageUsedOCR = NO;

                // No embedded text usually means a scan. Read the rendered page.
                if (cleanPageStr.length < 8) {
                    NSString *ocrText = RecognizeTextInPage(page);
                    ocrText = [ocrText stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
                    if (ocrText.length > 0) {
                        cleanPageStr = ocrText;
                        pageUsedOCR = YES;
                        usedOCR = YES;
                    }
                }

                totalCharacters += [cleanPageStr length];
                [pagesArray addObject:@{
                    @"page": @(i + 1),
                    @"characters": @([cleanPageStr length]),
                    @"text": cleanPageStr,
                    @"ocr": @(pageUsedOCR)
                }];

                if (i > 0) {
                    [fullText appendString:@"\n\n"];
                }
                [fullText appendFormat:@"--- PAGE %lu ---\n%@", (unsigned long)(i + 1), cleanPageStr];
            }
        }

        NSDictionary *docAttributes = [pdfDoc documentAttributes];
        NSString *title = docAttributes[PDFDocumentTitleAttribute] ?: [filePath lastPathComponent];
        NSString *author = docAttributes[PDFDocumentAuthorAttribute] ?: @"";

        NSDictionary *result = @{
            @"success": @YES,
            @"title": title,
            @"author": author,
            @"totalPages": @(totalPages),
            @"processedPages": @(pagesToProcess),
            @"characterCount": @(totalCharacters),
            @"usedOCR": @(usedOCR),
            @"text": fullText,
            @"pages": pagesArray
        };

        NSError *jsonErr = nil;
        NSData *jsonData = [NSJSONSerialization dataWithJSONObject:result options:0 error:&jsonErr];
        if (jsonErr || !jsonData) {
            fprintf(stderr, "JSON serialization error: %s\n", [[jsonErr localizedDescription] UTF8String]);
            return 1;
        }

        fwrite([jsonData bytes], 1, [jsonData length], stdout);
        printf("\n");
        return 0;
    }
}
