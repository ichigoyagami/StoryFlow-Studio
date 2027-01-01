#include <stdint.h>
#include <stdio.h>
#include <string.h>

#pragma pack(push, 1)
typedef struct PayloadFooter {
    char magic[8];
    uint64_t payload_size;
} PayloadFooter;
#pragma pack(pop)

static int copy_file(FILE *source, FILE *target) {
    unsigned char buffer[1024 * 1024];
    size_t count;
    while ((count = fread(buffer, 1, sizeof(buffer), source)) > 0) {
        if (fwrite(buffer, 1, count, target) != count) return 0;
    }
    return ferror(source) == 0;
}

int main(int argc, char **argv) {
    if (argc != 4) {
        fprintf(stderr, "Usage: JoinPayload STUB PAYLOAD OUTPUT\n");
        return 1;
    }

    FILE *stub = fopen(argv[1], "rb");
    FILE *payload = fopen(argv[2], "rb");
    FILE *output = fopen(argv[3], "wb");
    if (!stub || !payload || !output) {
        fprintf(stderr, "Could not open an input or output file.\n");
        return 2;
    }

    if (fseek(payload, 0, SEEK_END) != 0) return 3;
    long payload_length = ftell(payload);
    if (payload_length <= 0 || fseek(payload, 0, SEEK_SET) != 0) return 4;

    if (!copy_file(stub, output) || !copy_file(payload, output)) return 5;

    PayloadFooter footer;
    memcpy(footer.magic, "SFPAYLD1", 8);
    footer.payload_size = (uint64_t)payload_length;
    if (fwrite(&footer, 1, sizeof(footer), output) != sizeof(footer)) return 6;

    fclose(stub);
    fclose(payload);
    if (fclose(output) != 0) return 7;
    return 0;
}
