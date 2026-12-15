"""FIFO with amortized O(1) removal and a hand-written binary min heap."""

from typing import Generic, TypeVar

T = TypeVar("T")


class FIFO(Generic[T]):
    def __init__(self):
        self.items: list[T] = []
        self.head = 0

    def push(self, item: T) -> None:
        self.items.append(item)

    def pop(self) -> T:
        if not self:
            raise IndexError("Cola vacía")
        item = self.items[self.head]
        self.head += 1
        if self.head > 128 and self.head * 2 > len(self.items):
            self.items = self.items[self.head :]
            self.head = 0
        return item

    def __len__(self) -> int:
        return len(self.items) - self.head

    def __iter__(self):
        return iter(self.items[self.head :])


class MinHeap(Generic[T]):
    def __init__(self):
        self.items: list[T] = []

    def push(self, item: T) -> None:
        self.items.append(item)
        i = len(self.items) - 1
        while i:
            parent = (i - 1) // 2
            if self.items[parent] <= self.items[i]:
                break
            self.items[parent], self.items[i] = self.items[i], self.items[parent]
            i = parent

    def pop(self) -> T:
        if not self.items:
            raise IndexError("Heap vacío")
        result = self.items[0]
        last = self.items.pop()
        if self.items:
            self.items[0] = last
            i = 0
            while 2 * i + 1 < len(self.items):
                child = 2 * i + 1
                if (
                    child + 1 < len(self.items)
                    and self.items[child + 1] < self.items[child]
                ):
                    child += 1
                if self.items[i] <= self.items[child]:
                    break
                self.items[i], self.items[child] = self.items[child], self.items[i]
                i = child
        return result

    def __len__(self) -> int:
        return len(self.items)
