#include <stdio.h>
#include <string.h>

#define FLAG_PATH "/opt/flags/level7.flag"
#define BAG_SIZE 8
#define MAX_STACK 99
#define DUNGEON_LEVEL 99

struct item_slot
{
    int item_id;
    int quantity;
};

struct player
{
    char name[16];
    int gold;
    int level;
    struct item_slot bag[BAG_SIZE];
};

static const char *item_names[] = {"(trống)", "Bình máu", "Bình mana", "Kiếm gỗ", "Khiên sắt", "Bánh mì"};

#define ITEM_COUNT ((int)(sizeof(item_names) / sizeof(item_names[0])))

static void print_flag(void)
{
    FILE *file = fopen(FLAG_PATH, "r");
    char flag[128];

    if (file == NULL)
    {
        puts("Không đọc được flag. Vui lòng báo giảng viên.");
        return;
    }
    if (fgets(flag, sizeof(flag), file) != NULL)
    {
        printf("%s", flag);
    }
    fclose(file);
}

static int read_line(char *buffer, size_t size)
{
    int c;

    if (fgets(buffer, (int)size, stdin) == NULL)
    {
        return 0;
    }
    if (strchr(buffer, '\n') == NULL)
    {
        while ((c = getchar()) != '\n' && c != EOF)
        {
        }
    }
    buffer[strcspn(buffer, "\r\n")] = '\0';
    return 1;
}

static int put_item(struct player *player, int slot, int item_id, int quantity)
{
    struct item_slot *target;

    if (slot > BAG_SIZE)
    {
        printf("Túi chỉ có %d ô.\n", BAG_SIZE);
        return 0;
    }
    if (item_id < 1 || item_id >= ITEM_COUNT)
    {
        puts("Vật phẩm không tồn tại.");
        return 0;
    }
    if (quantity < 1 || quantity > MAX_STACK)
    {
        printf("Mỗi ô chứa từ 1 đến %d vật phẩm.\n", MAX_STACK);
        return 0;
    }

    target = &player->bag[slot - 1];
    target->item_id = item_id;
    target->quantity = quantity;
    return 1;
}

static void show_bag(const struct player *player)
{
    for (int i = 0; i < BAG_SIZE; i++)
    {
        const struct item_slot *slot = &player->bag[i];

        if (slot->item_id > 0 && slot->item_id < ITEM_COUNT)
        {
            printf("  Ô %d: %s x%d\n", i + 1, item_names[slot->item_id], slot->quantity);
        }
    }
}

int main(void)
{
    struct player player = {"Hiệp sĩ", 150, 3, {{0, 0}}};
    char line[128];
    int slot;
    int item_id;
    int quantity;

    puts("=== Hầm Ngục Cổ — RPG ===");
    puts("Lệnh: put <ô 1-8> <mã vật phẩm> <số lượng> | bag | stats | dungeon");
    for (int i = 1; i < ITEM_COUNT; i++)
    {
        printf("  [%d] %s\n", i, item_names[i]);
    }
    putchar('\n');

    while (read_line(line, sizeof(line)))
    {
        if (sscanf(line, "put %d %d %d", &slot, &item_id, &quantity) == 3)
        {
            if (put_item(&player, slot, item_id, quantity))
            {
                printf("Đã cất %d %s vào ô %d.\n", quantity, item_names[item_id], slot);
            }
        }
        else if (strcmp(line, "bag") == 0)
        {
            show_bag(&player);
        }
        else if (strcmp(line, "stats") == 0)
        {
            printf("%s — cấp %d — %d vàng\n", player.name, player.level, player.gold);
        }
        else if (strcmp(line, "dungeon") == 0)
        {
            if (player.level < DUNGEON_LEVEL)
            {
                printf("Cần đạt cấp %d để vào hầm bí mật.\n", DUNGEON_LEVEL);
                continue;
            }
            printf("Bạn mở được rương báu: ");
            print_flag();
        }
        else
        {
            puts("Lệnh không hợp lệ.");
        }
    }
    return 0;
}
